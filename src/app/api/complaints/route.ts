import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth, requireRole } from '@/lib/authorization/guards';
import { ComplaintService } from '@/modules/complaints/complaint.service';
import { formatErrorResponse } from '@/lib/errors';
import { parsePagination } from '@/lib/validation/common';
import { ComplaintCategory, ComplaintStatus } from '@prisma/client';

const createComplaintSchema = z.object({
  category: z.enum([
    'ELECTRICAL',
    'PLUMBING',
    'HOUSEKEEPING',
    'FURNITURE',
    'INTERNET',
    'MESS',
    'SECURITY',
    'OTHER',
  ]),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  title: z
    .string()
    .trim()
    .min(4, 'Title must be at least 4 characters')
    .max(160),
  description: z
    .string()
    .trim()
    .min(10, 'Please provide at least 10 characters describing the issue')
    .max(2000),
  roomNumber: z.string().trim().max(32).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    const url = new URL(request.url);
    const { page, limit } = parsePagination(url);

    const statusParam = url.searchParams.get(
      'status'
    ) as ComplaintStatus | null;
    const categoryParam = url.searchParams.get(
      'category'
    ) as ComplaintCategory | null;
    const hostelId = url.searchParams.get('hostelId') || undefined;
    const search = url.searchParams.get('search') || undefined;

    const result = await ComplaintService.listComplaints(user, {
      page,
      limit,
      status: statusParam || undefined,
      category: categoryParam || undefined,
      hostelId,
      search,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireRole(request, ['STUDENT']);
    const body = await request.json();
    const parsed = createComplaintSchema.parse(body);

    const complaint = await ComplaintService.createComplaint(user, parsed);
    return NextResponse.json(
      { success: true, data: complaint },
      { status: 201 }
    );
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
