import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { StudentService } from '@/modules/students/student.service';
import { formatErrorResponse } from '@/lib/errors';

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters'),
  email: z.string().trim().email('Please enter a valid institutional email'),
  rollNumber: z
    .string()
    .trim()
    .min(2, 'Roll number must be at least 2 characters'),
  department: z.string().trim().optional(),
  phoneNumber: z.string().trim().optional(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'UNSPECIFIED']).optional(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(
      /^(?=.*[A-Za-z])(?=.*\d).+$/,
      'Password must contain at least one letter and one number'
    ),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = registerSchema.parse(body);

    const result = await StudentService.registerStudent({
      fullName: parsed.fullName,
      email: parsed.email,
      rollNumber: parsed.rollNumber,
      phoneNumber: parsed.phoneNumber || undefined,
      gender: parsed.gender || 'UNSPECIFIED',
      password: parsed.password,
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
