import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { StudentService } from '@/modules/students/student.service';
import { formatErrorResponse } from '@/lib/errors';

const registerSchema = z.object({
  fullName: z.string().min(2, 'Full name must be at least 2 characters'),
  email: z.string().email('Please enter a valid institutional email'),
  rollNumber: z.string().min(2, 'Roll number must be at least 2 characters'),
  department: z.string().optional(),
  phoneNumber: z.string().optional(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = registerSchema.parse(body);

    const result = await StudentService.registerStudent({
      fullName: parsed.fullName,
      email: parsed.email,
      rollNumber: parsed.rollNumber,
      phoneNumber: parsed.phoneNumber,
      password: parsed.password || 'HostelFlow@2026',
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Student account onboarding registered successfully',
        data: {
          studentId: result.student.id,
          userId: result.user.id,
          rollNumber: result.student.rollNumber,
          email: result.user.email,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
