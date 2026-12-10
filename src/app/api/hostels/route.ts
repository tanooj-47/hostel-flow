import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth, requireRole } from '@/lib/authorization/guards';
import { HostelService } from '@/modules/hostel/hostel.service';
import { formatErrorResponse } from '@/lib/errors';
import { parsePagination } from '@/lib/validation/common';

const createHostelSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  genderDesignation: z.enum(['MALE', 'FEMALE', 'COED']).default('COED'),
  address: z.string().optional(),
});

export async function GET(request: NextRequest) {
  try {
    await requireAuth(request);
    const url = new URL(request.url);
    const { page, limit } = parsePagination(url);

    const result = await HostelService.listHostels(page, limit);
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireRole(request, ['SUPER_ADMIN', 'HOSTEL_ADMIN']);
    const body = await request.json();
    const parsed = createHostelSchema.parse(body);

    const hostel = await HostelService.createHostel(parsed);
    return NextResponse.json({ success: true, data: hostel }, { status: 201 });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
