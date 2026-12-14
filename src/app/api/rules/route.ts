import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { hasRole } from '@/lib/authorization/rbac';
import { resolveAuthorizedRuleHostelId } from '@/lib/authorization/rule-scope';
import { RuleEngineService } from '@/modules/rules/rule-engine.service';
import { prisma } from '@/lib/prisma';
import { formatErrorResponse } from '@/lib/errors';

export const dynamic = 'force-dynamic';

const createRuleSchema = z.object({
  hostelId: z.string().uuid().nullable().optional(),
  code: z.string().min(2).max(50),
  name: z.string().min(2),
  description: z.string().optional(),
  category: z.enum([
    'CURFEW',
    'ENTRY_RESTRICTION',
    'EXIT_RESTRICTION',
    'VISITOR',
    'DISCIPLINARY',
  ]),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
      'WARDEN',
    ]);
    const body = await request.json();
    const parsed = createRuleSchema.parse(body);

    const authorizedHostelId = resolveAuthorizedRuleHostelId(
      user,
      parsed.hostelId
    );

    const rule = await RuleEngineService.createRule({
      ...parsed,
      hostelId: authorizedHostelId,
      authorUserId: user.id,
    });

    return NextResponse.json({ success: true, data: rule }, { status: 201 });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
      'WARDEN',
      'SECURITY_GUARD',
      'STUDENT',
    ]);
    const searchParams = request.nextUrl.searchParams;
    const requestedHostelId = searchParams.get('hostelId');
    const category = searchParams.get('category') as any;

    const where: any = {};
    if (category) where.category = category;

    const isSuperAdmin = hasRole(user, ['SUPER_ADMIN']);
    if (isSuperAdmin) {
      if (requestedHostelId) where.hostelId = requestedHostelId;
    } else {
      const assignedHostelIds = user.roles
        .filter((r) => r.scopeType === 'HOSTEL' && r.hostelId)
        .map((r) => r.hostelId as string);
      if (assignedHostelIds.length > 0) {
        where.OR = [
          { hostelId: { in: assignedHostelIds } },
          { hostelId: null },
        ];
      } else if (requestedHostelId) {
        where.hostelId = requestedHostelId;
      }
    }

    const rules = await prisma.hostelRule.findMany({
      where,
      include: {
        hostel: { select: { id: true, name: true, code: true } },
        ruleVersions: {
          include: {
            conditions: true,
            schedules: {
              orderBy: [
                { priorityPrecedence: 'desc' },
                { createdAt: 'desc' },
                { id: 'asc' },
              ],
            },
          },
          orderBy: { versionNumber: 'desc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json(
      { success: true, data: rules },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
