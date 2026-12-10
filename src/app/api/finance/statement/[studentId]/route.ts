import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/authorization/guards';
import { canAccessStudentResource } from '@/lib/authorization/rbac';
import { FinanceService } from '@/modules/finance/finance.service';
import { prisma } from '@/lib/prisma';
import { formatErrorResponse } from '@/lib/errors';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ studentId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { studentId } = await params;

    const targetStudent = await prisma.student.findUnique({
      where: { id: studentId },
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
        },
      },
    });

    if (!targetStudent) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'NOT_FOUND',
            message: 'Student financial account not found',
          },
        },
        { status: 404 }
      );
    }

    const studentHostelId =
      targetStudent.allocations[0]?.bed?.room?.floor?.block?.hostelId ?? null;
    if (
      !canAccessStudentResource(user, targetStudent.userId, studentHostelId)
    ) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'FORBIDDEN',
            message:
              'Access denied: You are not authorized to view this student statement',
          },
        },
        { status: 403 }
      );
    }

    const statement = await FinanceService.getStudentStatement(studentId);

    const generalAccount = await prisma.generalAccount.findFirst({
      where: { studentFinancialAccount: { studentId } },
      include: {
        ledgerEntries: {
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
      },
    });

    const entries = (generalAccount?.ledgerEntries || []).map((le) => ({
      id: le.id,
      entryType: le.entryDirection,
      amount: Number(le.amount),
      narration: le.narration,
      effectiveDate: le.createdAt.toISOString(),
      account: {
        accountName: generalAccount?.name || 'Student Account',
        accountCode: generalAccount?.accountNumber || 'GA-1100',
      },
    }));

    return NextResponse.json({
      success: true,
      data: {
        ...statement,
        accountNumber: statement.accountNumber,
        currentBalance: Number(statement.currentBalance),
        status: 'ACTIVE',
        entries,
      },
    });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
