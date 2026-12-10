import { prisma } from '@/lib/prisma';
import { AppError } from '@/lib/errors';
import {
  buildPaginatedResponse,
  PaginatedResult,
} from '@/lib/validation/common';

export interface CreateHostelInput {
  name: string;
  code: string;
  genderDesignation: 'MALE' | 'FEMALE' | 'COED';
  address?: string;
}

export interface CreateBlockInput {
  hostelId: string;
  blockCode: string;
  blockName: string;
}

export interface CreateRoomInput {
  floorId: string;
  roomNumber: string;
  roomType?: 'SINGLE' | 'DOUBLE' | 'TRIPLE' | 'DORMITORY';
  maxCapacity?: number;
}

export interface CreateBedInput {
  roomId: string;
  bedNumber: string;
}

export class HostelService {
  static async createHostel(input: CreateHostelInput) {
    const code = input.code.trim().toUpperCase();

    const existing = await prisma.hostel.findUnique({ where: { code } });
    if (existing) {
      throw AppError.conflict(`Hostel with code ${code} already exists`);
    }

    return await prisma.hostel.create({
      data: {
        name: input.name.trim(),
        code,
        genderDesignation: input.genderDesignation,
        address: input.address?.trim(),
        isActive: true,
      },
    });
  }

  static async getHostelById(hostelId: string) {
    const hostel = await prisma.hostel.findUnique({
      where: { id: hostelId },
      include: {
        blocks: {
          include: {
            floors: {
              include: {
                rooms: {
                  include: {
                    beds: true,
                  },
                },
              },
            },
          },
        },
        messFacilities: true,
      },
    });

    if (!hostel) {
      throw AppError.notFound(`Hostel with ID ${hostelId} not found`);
    }

    return hostel;
  }

  static async listHostels(
    page = 1,
    limit = 20
  ): Promise<PaginatedResult<unknown>> {
    const skip = (page - 1) * limit;

    const [total, data] = await Promise.all([
      prisma.hostel.count({ where: { isActive: true } }),
      prisma.hostel.findMany({
        where: { isActive: true },
        skip,
        take: limit,
        orderBy: { code: 'asc' },
        include: {
          blocks: {
            include: {
              floors: {
                include: {
                  rooms: true,
                },
              },
            },
          },
        },
      }),
    ]);

    return buildPaginatedResponse(data, total, page, limit);
  }

  static async createBlock(input: CreateBlockInput) {
    const hostel = await prisma.hostel.findUnique({
      where: { id: input.hostelId },
    });
    if (!hostel) {
      throw AppError.notFound(`Hostel with ID ${input.hostelId} not found`);
    }

    return await prisma.hostelBlock.create({
      data: {
        hostelId: input.hostelId,
        blockCode: input.blockCode.trim().toUpperCase(),
        blockName: input.blockName.trim(),
      },
    });
  }

  static async createRoom(input: CreateRoomInput) {
    const floor = await prisma.floor.findUnique({
      where: { id: input.floorId },
    });
    if (!floor) {
      throw AppError.notFound(`Floor with ID ${input.floorId} not found`);
    }

    return await prisma.room.create({
      data: {
        floorId: input.floorId,
        roomNumber: input.roomNumber.trim(),
        roomType: input.roomType ?? 'DOUBLE',
        capacity: input.maxCapacity ?? 2,
      },
    });
  }

  static async createBed(input: CreateBedInput) {
    const room = await prisma.room.findUnique({
      where: { id: input.roomId },
      include: { beds: true },
    });

    if (!room) {
      throw AppError.notFound(`Room with ID ${input.roomId} not found`);
    }

    if (room.beds.length >= room.capacity) {
      throw AppError.badRequest(
        `Room ${room.roomNumber} has reached maximum capacity of ${room.capacity} beds`
      );
    }

    return await prisma.bed.create({
      data: {
        roomId: input.roomId,
        bedCode: input.bedNumber.trim().toUpperCase(),
        isAvailable: true,
      },
    });
  }

  static async getOccupancySummary(hostelId: string) {
    const hostel = await prisma.hostel.findUnique({
      where: { id: hostelId },
      include: {
        blocks: {
          include: {
            floors: {
              include: {
                rooms: {
                  include: {
                    beds: {
                      select: { id: true, isAvailable: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!hostel) {
      throw AppError.notFound(`Hostel with ID ${hostelId} not found`);
    }

    let totalBeds = 0;
    let occupiedBeds = 0;
    let availableBeds = 0;

    for (const block of hostel.blocks) {
      for (const floor of block.floors) {
        for (const room of floor.rooms) {
          for (const bed of room.beds) {
            totalBeds++;
            if (!bed.isAvailable) occupiedBeds++;
            else availableBeds++;
          }
        }
      }
    }

    const occupancyRate = totalBeds > 0 ? (occupiedBeds / totalBeds) * 100 : 0;

    return {
      hostelId: hostel.id,
      hostelCode: hostel.code,
      hostelName: hostel.name,
      totalBeds,
      occupiedBeds,
      availableBeds,
      occupancyPercentage: Math.round(occupancyRate * 100) / 100,
    };
  }
}
