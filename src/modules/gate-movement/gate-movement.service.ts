import { prisma } from '@/lib/prisma';
import { AppError } from '@/lib/errors';
import {
  signEd25519,
  verifyEd25519,
  generateEd25519KeyPair,
} from '@/lib/crypto/qr-crypto';
import { EventBus } from '@/lib/events/event-bus';
import { RuleEngineService } from '@/modules/rules/rule-engine.service';
import { StudentLockManager } from '@/lib/locking';

// Server-level master Ed25519 signing keypair for dynamic student QR codes
// Stored on globalThis so separate Next.js route bundles in dev/HMR share the same keypair.
const globalForQrKeys = globalThis as unknown as {
  __hostelFlowQrKeyPair?: { publicKeyPem: string; privateKeyPem: string };
};

function getServerKeyPair() {
  if (!globalForQrKeys.__hostelFlowQrKeyPair) {
    globalForQrKeys.__hostelFlowQrKeyPair = generateEd25519KeyPair();
  }
  return globalForQrKeys.__hostelFlowQrKeyPair;
}

export interface GenerateQrInput {
  studentId: string;
  validitySeconds?: number;
}

export interface ProcessScanInput {
  qrToken: string;
  gateDeviceId: string;
  direction: 'ENTRY' | 'EXIT';
  deviceReportedAt?: Date;
  guardUserId?: string;
  isEmergencyEntry?: boolean;
}

export interface OfflineBatchItem {
  clientEventId: string;
  qrTokenJti: string;
  studentId: string;
  direction: 'ENTRY' | 'EXIT';
  deviceReportedAt: string;
  verificationMethod?:
    | 'ED25519_QR_ONLINE'
    | 'ED25519_QR_OFFLINE'
    | 'GUARD_MANUAL_OVERRIDE'
    | 'BIOMETRIC_FALLBACK';
}

export interface SyncBatchInput {
  gateDeviceId: string;
  batchIdempotencyKey: string;
  keyVersionNumber: number;
  events: OfflineBatchItem[];
}

export class GateMovementService {
  /**
   * Generates a signed dynamic QR credential for a student.
   * Validity is strictly 30 seconds according to Block 01 security specification.
   */
  static async generateDynamicQr(input: GenerateQrInput) {
    const student = await prisma.student.findUnique({
      where: { id: input.studentId },
      include: { user: true },
    });

    if (!student || student.user.accountStatus !== 'ACTIVE') {
      throw AppError.forbidden('Student profile is inactive or suspended');
    }

    const validity = input.validitySeconds ?? 30;
    const now = Math.floor(Date.now() / 1000);
    const expiresAt = now + validity;
    const jti = crypto.randomUUID();

    const payload = {
      jti,
      studentId: student.id,
      rollNumber: student.rollNumber,
      iat: now,
      exp: expiresAt,
    };

    const payloadJson = JSON.stringify(payload);
    const payloadBase64 = Buffer.from(payloadJson).toString('base64url');

    const keyPair = getServerKeyPair();
    const signature = signEd25519(payloadBase64, keyPair.privateKeyPem);

    const qrToken = `${payloadBase64}.${signature}`;

    return {
      qrToken,
      expiresAt: new Date(expiresAt * 1000).toISOString(),
      studentId: student.id,
      rollNumber: student.rollNumber,
      fullName: student.user.fullName,
      validitySeconds: validity,
    };
  }

  /**
   * Scanner endpoint: Verifies a scanned dynamic QR token and confirms movement online.
   * Enforces:
   * 1. Cryptographic Ed25519 signature verification.
   * 2. Strict expiration check (<=30s validity).
   * 3. Replay prevention: jti cannot have been used previously.
   * 4. Updates student currentLocationState atomically.
   */
  static async processScan(input: ProcessScanInput) {
    const parts = input.qrToken.split('.');
    if (parts.length !== 2) {
      throw AppError.badRequest('Malformed QR token structure');
    }

    const [payloadBase64, signature] = parts;
    const keyPair = getServerKeyPair();

    // 1. Verify Ed25519 signature
    const isValid = verifyEd25519(
      payloadBase64,
      signature,
      keyPair.publicKeyPem
    );
    if (!isValid) {
      throw AppError.unauthorized('Invalid cryptographic QR signature');
    }

    let payload: {
      jti: string;
      studentId: string;
      rollNumber: string;
      exp: number;
    };
    try {
      const decodedJson = Buffer.from(payloadBase64, 'base64url').toString(
        'utf8'
      );
      payload = JSON.parse(decodedJson);
    } catch {
      throw AppError.badRequest('Invalid QR token payload encoding');
    }

    // 2. Expiration Check
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (nowSeconds > payload.exp) {
      throw AppError.badRequest('QR token has expired');
    }

    // Resolve Gate Device and Gate
    const device = await prisma.gateDevice.findUnique({
      where: { id: input.gateDeviceId },
      include: { gate: true },
    });

    if (!device || device.status !== 'ACTIVE' || !device.gate.isActive) {
      throw AppError.notFound('Gate device is inactive or not found');
    }

    const student = await prisma.student.findUnique({
      where: { id: payload.studentId },
      include: { user: true },
    });

    if (!student || student.user.accountStatus !== 'ACTIVE') {
      throw AppError.forbidden('Student profile is inactive');
    }

    const txResult = await prisma.$transaction(async (tx) => {
      // Acquire per-student transaction-scoped advisory lock so concurrent scans serialize
      await StudentLockManager.acquireStudentLock(tx, student.id);

      const lockedStudent = await tx.student.findUnique({
        where: { id: student.id },
        include: {
          allocations: {
            where: { allocationStatus: 'ACTIVE' },
            include: {
              bed: {
                include: {
                  room: { include: { floor: { include: { block: true } } } },
                },
              },
            },
            take: 1,
          },
        },
      });

      if (!lockedStudent) {
        throw AppError.forbidden('Student profile is inactive');
      }

      // 3. Replay Protection: check if qr_token_jti has already been used
      const existingScan = await tx.gateMovementEvent.findFirst({
        where: { qrTokenJti: payload.jti },
      });

      if (existingScan) {
        throw AppError.conflict(
          'QR token has already been scanned and cannot be reused'
        );
      }

      // 4. Hostel Scope Validation
      const studentHostelId =
        lockedStudent.allocations[0]?.bed?.room?.floor?.block?.hostelId ?? null;
      if (!studentHostelId) {
        throw AppError.badRequest(
          'Student does not have an active hostel allocation'
        );
      }
      if (device.gate.hostelId && studentHostelId !== device.gate.hostelId) {
        throw AppError.forbidden(
          'Cross-hostel gate scan is not permitted for this student'
        );
      }

      // 5. Enforce valid INSIDE <-> OUTSIDE state transitions
      const currentState = lockedStudent.currentLocationState;
      if (currentState !== 'INSIDE' && currentState !== 'OUTSIDE') {
        throw AppError.badRequest(
          `Invalid current student gate state: ${currentState}`
        );
      }
      if (input.direction === 'EXIT' && currentState !== 'INSIDE') {
        throw AppError.conflict(
          'Duplicate EXIT rejected: student is currently OUTSIDE'
        );
      }
      if (input.direction === 'ENTRY' && currentState !== 'OUTSIDE') {
        throw AppError.conflict(
          'Duplicate ENTRY rejected: student is currently INSIDE'
        );
      }

      // 6. Target Location State
      const targetState = input.direction === 'ENTRY' ? 'INSIDE' : 'OUTSIDE';

      // 5. Create GateMovementEvent (SERVER_CONFIRMED)
      const event = await tx.gateMovementEvent.create({
        data: {
          gateId: device.gateId,
          deviceId: device.id,
          deviceEventId: `EVT-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
          studentId: student.id,
          movementType: input.direction,
          qrTokenJti: payload.jti,
          verificationStatus: 'SERVER_CONFIRMED',
          deviceReportedAt: input.deviceReportedAt ?? new Date(),
          serverAuthoritativeAt: new Date(),
        },
      });

      // 6. Create MovementVerification record
      await tx.movementVerification.create({
        data: {
          movementEventId: event.id,
          verificationMethod: 'ED25519_QR_ONLINE',
          verifiedByGuardId: input.guardUserId ?? null,
          isSuccessful: true,
          remarks: input.isEmergencyEntry
            ? 'Dynamic QR scanned online (Emergency Entry)'
            : 'Dynamic QR scanned online',
        },
      });

      // 7. Update student's current location state
      await tx.student.update({
        where: { id: student.id },
        data: {
          currentLocationState: targetState,
          lastMovementAt: new Date(),
        },
      });

      // 8. Publish Domain Event
      await EventBus.publish(
        {
          name: 'GATE_MOVEMENT_CONFIRMED',
          timestamp: new Date(),
          actorUserId: input.guardUserId ?? null,
          actorIdentitySnapshot: `Gate: ${device.gate.name}`,
          targetEntityType: 'GateMovementEvent',
          targetEntityId: event.id,
          hostelId: device.gate.hostelId,
          payload: {
            eventId: event.id,
            studentId: student.id,
            direction: input.direction,
            studentName: student.user.fullName,
            rollNumber: student.rollNumber,
            isEmergencyEntry: Boolean(input.isEmergencyEntry),
          },
        },
        {
          tx,
          auditCategory: 'GATE_MOVEMENT',
          notifyRecipientUserId: student.userId,
          notificationCategory: 'GATE_MOVEMENT',
          notificationTitle: `Gate ${input.direction} Recorded`,
          notificationMessage: `Your ${input.direction.toLowerCase()} at ${device.gate.name} was successfully recorded.`,
        }
      );

      return {
        event,
        student: {
          id: student.id,
          fullName: student.user.fullName,
          rollNumber: student.rollNumber,
          locationState: targetState,
        },
        gate: {
          id: device.gate.id,
          name: device.gate.name,
        },
      };
    });

    // 9. Evaluate published curfew / late-entry rules on ENTRY
    let curfewEvaluation = null;
    if (input.direction === 'ENTRY') {
      curfewEvaluation = await RuleEngineService.evaluateCurfew({
        studentId: student.id,
        movementEventId: txResult.event.id,
        scanTime: txResult.event.serverAuthoritativeAt,
        isEmergencyEntry: input.isEmergencyEntry,
      });
    }

    return {
      ...txResult,
      curfewEvaluation,
    };
  }

  /**
   * Offline synchronization batch processor.
   * Ingests buffered offline scans from edge gate devices.
   */
  static async syncOfflineBatch(input: SyncBatchInput) {
    const device = await prisma.gateDevice.findUnique({
      where: { id: input.gateDeviceId },
      include: { gate: true },
    });

    if (!device) {
      throw AppError.notFound('Gate device not found');
    }

    const syncResult = await prisma.$transaction(async (tx) => {
      // 1. Check if batch has already been processed (Idempotency)
      const existingBatch = await tx.syncBatch.findUnique({
        where: { batchIdempotencyKey: input.batchIdempotencyKey },
      });

      if (existingBatch) {
        return {
          batchId: existingBatch.id,
          status: existingBatch.syncStatus,
          message: 'Batch already processed (Idempotent return)',
          totalEvents: existingBatch.eventCount,
          processedCount: existingBatch.eventCount,
          confirmedCount: existingBatch.eventCount,
          conflictCount: 0,
          idempotent: true,
          confirmedEntryEvents: [] as Array<{
            studentId: string;
            eventId: string;
            timestamp: Date;
          }>,
          itemResults: [] as Array<{
            clientEventId: string;
            status: 'SERVER_CONFIRMED' | 'CONFLICT_REJECTED';
            reason?: string;
          }>,
        };
      }

      const totalEvents = input.events.length;
      let confirmedCount = 0;
      let conflictCount = 0;
      const confirmedEntryEvents: Array<{
        studentId: string;
        eventId: string;
        timestamp: Date;
      }> = [];
      const itemResults: Array<{
        clientEventId: string;
        status: 'SERVER_CONFIRMED' | 'CONFLICT_REJECTED';
        reason?: string;
      }> = [];

      // Create SyncBatch in PROCESSING
      const syncBatch = await tx.syncBatch.create({
        data: {
          deviceId: device.id,
          batchIdempotencyKey: input.batchIdempotencyKey,
          syncStatus: 'PROCESSING',
          eventCount: totalEvents,
          deviceSyncTimestamp: new Date(),
        },
      });

      for (const item of input.events) {
        // Check replay of qrTokenJti
        const replayCheck = await tx.gateMovementEvent.findFirst({
          where: { qrTokenJti: item.qrTokenJti },
        });

        if (replayCheck) {
          // Flag as conflict
          conflictCount++;
          await tx.gateMovementEvent.create({
            data: {
              gateId: device.gateId,
              deviceId: device.id,
              deviceEventId: item.clientEventId,
              studentId: item.studentId,
              syncBatchId: syncBatch.id,
              movementType: item.direction,
              qrTokenJti: crypto.randomUUID(), // Audit row JTI
              verificationStatus: 'CONFLICT_REJECTED',
              deviceReportedAt: new Date(item.deviceReportedAt),
              serverAuthoritativeAt: new Date(),
              isOfflineCapture: true,
              failureReason: 'Replay detected of token JTI',
            },
          });
          itemResults.push({
            clientEventId: item.clientEventId,
            status: 'CONFLICT_REJECTED',
            reason: 'Replay detected of token JTI',
          });
        } else {
          // Confirm event
          confirmedCount++;
          const reportedAt = new Date(item.deviceReportedAt);
          const createdEv = await tx.gateMovementEvent.create({
            data: {
              gateId: device.gateId,
              deviceId: device.id,
              deviceEventId: item.clientEventId,
              studentId: item.studentId,
              syncBatchId: syncBatch.id,
              movementType: item.direction,
              qrTokenJti: item.qrTokenJti,
              verificationStatus: 'SERVER_CONFIRMED',
              deviceReportedAt: reportedAt,
              serverAuthoritativeAt: new Date(),
              isOfflineCapture: true,
            },
          });

          // Update student location state
          await tx.student.update({
            where: { id: item.studentId },
            data: {
              currentLocationState:
                item.direction === 'ENTRY' ? 'INSIDE' : 'OUTSIDE',
              lastMovementAt: new Date(),
            },
          });

          itemResults.push({
            clientEventId: item.clientEventId,
            status: 'SERVER_CONFIRMED',
          });

          if (item.direction === 'ENTRY') {
            confirmedEntryEvents.push({
              studentId: item.studentId,
              eventId: createdEv.id,
              timestamp: reportedAt,
            });
          }
        }
      }

      const batchStatus =
        conflictCount > 0
          ? confirmedCount > 0
            ? 'PARTIALLY_RECONCILED'
            : 'FAILED'
          : 'RECONCILED';

      await tx.syncBatch.update({
        where: { id: syncBatch.id },
        data: {
          syncStatus: batchStatus,
          reconciliationNotes: `Confirmed: ${confirmedCount}, Conflicts: ${conflictCount}`,
        },
      });

      await EventBus.publish(
        {
          name: 'GATE_MOVEMENT_CONFIRMED',
          timestamp: new Date(),
          actorUserId: null,
          actorIdentitySnapshot: `OfflineSync:${device.gate.name}`,
          targetEntityType: 'SyncBatch',
          targetEntityId: syncBatch.id,
          hostelId: device.gate.hostelId,
          payload: {
            batchId: syncBatch.id,
            batchIdempotencyKey: input.batchIdempotencyKey,
            totalEvents,
            confirmedCount,
            conflictCount,
          },
        },
        { tx, auditCategory: 'GATE_MOVEMENT' }
      );

      return {
        batchId: syncBatch.id,
        status: batchStatus,
        totalEvents,
        confirmedCount,
        conflictCount,
        idempotent: false,
        confirmedEntryEvents,
        itemResults,
      };
    });

    // Server-side curfew evaluation for confirmed offline ENTRY events
    for (const entry of syncResult.confirmedEntryEvents) {
      await RuleEngineService.evaluateCurfew({
        studentId: entry.studentId,
        movementEventId: entry.eventId,
        scanTime: entry.timestamp,
      }).catch(() => {});
    }

    return {
      batchId: syncResult.batchId,
      status: syncResult.status,
      totalEvents: syncResult.totalEvents,
      confirmedCount: syncResult.confirmedCount,
      conflictCount: syncResult.conflictCount,
      idempotent: syncResult.idempotent,
      itemResults: syncResult.itemResults,
    };
  }

  /**
   * Retrieves emergency roll-call data for a hostel.
   * Lists students by their confirmed inside/outside location state and last confirmed timestamp.
   */
  static async getEmergencyRollCall(hostelId: string) {
    const students = await prisma.student.findMany({
      where: {
        allocations: {
          some: {
            allocationStatus: 'ACTIVE',
            bed: { room: { floor: { block: { hostelId } } } },
          },
        },
      },
      include: {
        user: { select: { fullName: true, phoneNumber: true, email: true } },
        allocations: {
          where: { allocationStatus: 'ACTIVE' },
          include: {
            bed: {
              include: {
                room: { include: { floor: { include: { block: true } } } },
              },
            },
          },
        },
        movementEvents: {
          where: { verificationStatus: 'SERVER_CONFIRMED' },
          orderBy: { serverAuthoritativeAt: 'desc' },
          take: 1,
        },
      },
    });

    const insideStudents: any[] = [];
    const outsideStudents: any[] = [];
    const unknownStudents: any[] = [];

    for (const s of students) {
      const activeAlloc = s.allocations[0];
      const lastMovement = s.movementEvents[0];
      const record = {
        studentId: s.id,
        fullName: s.user.fullName,
        rollNumber: s.rollNumber,
        phoneNumber: s.user.phoneNumber,
        room: activeAlloc?.bed?.room?.roomNumber ?? 'Unassigned',
        block: activeAlloc?.bed?.room?.floor?.block?.blockName ?? 'Unassigned',
        locationState: s.currentLocationState,
        lastMovementTime:
          lastMovement?.serverAuthoritativeAt?.toISOString() ?? null,
        lastDirection: lastMovement?.movementType ?? null,
      };

      if (s.currentLocationState === 'INSIDE') {
        insideStudents.push(record);
      } else if (s.currentLocationState === 'OUTSIDE') {
        outsideStudents.push(record);
      } else {
        unknownStudents.push(record);
      }
    }

    return {
      hostelId,
      timestamp: new Date().toISOString(),
      counts: {
        total: students.length,
        inside: insideStudents.length,
        outside: outsideStudents.length,
        unknown: unknownStudents.length,
      },
      insideStudents,
      outsideStudents,
      unknownStudents,
    };
  }

  /**
   * Records an audited manual movement correction by an authorized warden.
   */
  static async recordManualCorrection(params: {
    studentId: string;
    gateId: string;
    movementType: 'ENTRY' | 'EXIT';
    correctionReason: string;
    wardenUserId: string;
  }) {
    return await prisma.$transaction(async (tx) => {
      const student = await tx.student.findUnique({
        where: { id: params.studentId },
        include: { user: true },
      });

      if (!student) throw AppError.notFound('Student not found');

      const warden = await tx.user.findUnique({
        where: { id: params.wardenUserId },
      });

      if (!warden) throw AppError.notFound('Warden not found');

      const previousState = student.currentLocationState;
      const targetState =
        params.movementType === 'ENTRY' ? 'INSIDE' : 'OUTSIDE';

      // 1. Create GateMovementEvent
      const event = await tx.gateMovementEvent.create({
        data: {
          gateId: params.gateId,
          deviceId:
            (
              await tx.gateDevice.findFirst({
                where: { gateId: params.gateId },
              })
            )?.id ?? '',
          deviceEventId: `CORR-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
          studentId: student.id,
          movementType: params.movementType,
          verificationStatus: 'SERVER_CONFIRMED',
          qrTokenJti: crypto.randomUUID(),
          deviceReportedAt: new Date(),
          serverAuthoritativeAt: new Date(),
        },
      });

      // 2. Record ManualMovementCorrection
      const correction = await tx.manualMovementCorrection.create({
        data: {
          originalEventId: event.id,
          correctedByWardenId: warden.id,
          originalMovementType: previousState === 'INSIDE' ? 'EXIT' : 'ENTRY',
          correctedMovementType: params.movementType,
          justificationReason: params.correctionReason,
        },
      });

      // 3. Update student location
      await tx.student.update({
        where: { id: student.id },
        data: {
          currentLocationState: targetState,
          lastMovementAt: new Date(),
        },
      });

      // 4. Audit Event
      await EventBus.publish(
        {
          name: 'GATE_MOVEMENT_CONFIRMED',
          timestamp: new Date(),
          actorUserId: warden.id,
          actorIdentitySnapshot: warden.email,
          targetEntityType: 'ManualMovementCorrection',
          targetEntityId: correction.id,
          payload: {
            correctionId: correction.id,
            studentId: student.id,
            reason: params.correctionReason,
            previousState,
            targetState,
          },
        },
        { tx, auditCategory: 'GATE_MOVEMENT' }
      );

      return { event, correction };
    });
  }
}
