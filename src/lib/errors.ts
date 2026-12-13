import { ZodError } from 'zod';

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'INTERNAL_SERVER_ERROR'
  | 'BAD_REQUEST'
  | 'DATABASE_UNAVAILABLE'
  | 'SERVICE_UNAVAILABLE'
  | 'PAYMENT_GATEWAY_NOT_CONFIGURED'
  | 'GATEWAY_API_ERROR';

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(
    message: string,
    code: ErrorCode = 'INTERNAL_SERVER_ERROR',
    statusCode: number = 500,
    details?: unknown
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    Object.setPrototypeOf(this, AppError.prototype);
  }

  static badRequest(message: string, details?: unknown) {
    return new AppError(message, 'BAD_REQUEST', 400, details);
  }

  static unauthorized(message = 'Unauthorized') {
    return new AppError(message, 'UNAUTHORIZED', 401);
  }

  static forbidden(message = 'Forbidden') {
    return new AppError(message, 'FORBIDDEN', 403);
  }

  static notFound(message = 'Resource not found') {
    return new AppError(message, 'NOT_FOUND', 404);
  }

  static conflict(message: string, details?: unknown) {
    return new AppError(message, 'CONFLICT', 409, details);
  }

  static internal(message = 'Internal server error', details?: unknown) {
    return new AppError(message, 'INTERNAL_SERVER_ERROR', 500, details);
  }
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
  };
}

export function formatErrorResponse(error: unknown): {
  statusCode: number;
  body: ApiErrorResponse;
} {
  if (error instanceof AppError) {
    return {
      statusCode: error.statusCode,
      body: {
        success: false,
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      },
    };
  }

  // Zod validation errors -> HTTP 400 with field-level details
  if (
    error instanceof ZodError ||
    (typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      (error as { name: string }).name === 'ZodError' &&
      'issues' in error)
  ) {
    const issues = (error as ZodError).issues ?? [];
    return {
      statusCode: 400,
      body: {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: issues[0]?.message || 'Invalid request payload',
          details: issues.map((i) => ({
            path: i.path.join('.'),
            message: i.message,
          })),
        },
      },
    };
  }

  // Database connectivity failures (PrismaClientInitializationError / connection refused)
  const isPrismaInitError =
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name: string }).name === 'PrismaClientInitializationError';

  const isConnRefused =
    error instanceof Error &&
    (error.message.includes("Can't reach database server") ||
      error.message.includes('ECONNREFUSED') ||
      error.message.includes('P1001') ||
      error.message.includes('connect ECONNREFUSED'));

  if (isPrismaInitError || isConnRefused) {
    const isDev = process.env.NODE_ENV !== 'production';
    if (isDev) {
      console.error(
        '[Database Unavailable] PostgreSQL is not reachable at localhost:5432:',
        error instanceof Error ? error.message : error
      );
    }
    return {
      statusCode: 503,
      body: {
        success: false,
        error: {
          code: 'DATABASE_UNAVAILABLE',
          message: isDev
            ? 'Database server is unreachable at localhost:5432. Please ensure PostgreSQL is running and seed data is populated (run "npm run db:seed" once online).'
            : 'Service temporarily unavailable. Please try again later.',
        },
      },
    };
  }

  // Server-side diagnostic log for unexpected errors in development
  if (process.env.NODE_ENV !== 'production') {
    console.error('[Unhandled Internal Error]:', error);
  }

  return {
    statusCode: 500,
    body: {
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected internal error occurred',
      },
    },
  };
}
