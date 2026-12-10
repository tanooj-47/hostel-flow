type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LogPayload {
  message: string;
  context?: string;
  correlationId?: string;
  data?: Record<string, unknown>;
  error?: Error | unknown;
}

const LOG_PRIORITY: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const SENSITIVE_KEY_PATTERN =
  /password|passwordhash|token|secret|jwt|authorization|cookie|session|privatekey|cvv|database_url|connectionstring|apikey|qrsecret|x-razorpay-signature/i;

function redactSensitiveData<T>(obj: T): T {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj !== 'object') return obj;

  if (Array.isArray(obj)) {
    return obj.map((item) => redactSensitiveData(item)) as unknown as T;
  }

  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      result[key] = '[REDACTED]';
    } else if (typeof value === 'object' && value !== null) {
      result[key] = redactSensitiveData(value);
    } else {
      result[key] = value;
    }
  }
  return result as T;
}

export class Logger {
  private currentLevel: LogLevel = 'info';

  constructor(level: LogLevel = 'info') {
    this.currentLevel = level;
  }

  private shouldLog(level: LogLevel): boolean {
    return LOG_PRIORITY[level] >= LOG_PRIORITY[this.currentLevel];
  }

  private format(level: LogLevel, payload: LogPayload): string {
    const timestamp = new Date().toISOString();
    const sanitizedData = payload.data
      ? redactSensitiveData(payload.data)
      : undefined;

    const entry = {
      timestamp,
      level: level.toUpperCase(),
      context: payload.context || 'App',
      ...(payload.correlationId
        ? { correlationId: payload.correlationId }
        : {}),
      message: payload.message,
      ...(sanitizedData ? { data: sanitizedData } : {}),
      ...(payload.error instanceof Error
        ? {
            error: {
              name: payload.error.name,
              message: payload.error.message,
              stack: payload.error.stack,
            },
          }
        : payload.error
          ? { error: payload.error }
          : {}),
    };

    return JSON.stringify(entry);
  }

  debug(
    message: string,
    context?: string,
    data?: Record<string, unknown>
  ): void {
    if (this.shouldLog('debug')) {
      console.debug(this.format('debug', { message, context, data }));
    }
  }

  info(
    message: string,
    context?: string,
    data?: Record<string, unknown>
  ): void {
    if (this.shouldLog('info')) {
      console.info(this.format('info', { message, context, data }));
    }
  }

  warn(
    message: string,
    context?: string,
    data?: Record<string, unknown>
  ): void {
    if (this.shouldLog('warn')) {
      console.warn(this.format('warn', { message, context, data }));
    }
  }

  error(
    message: string,
    context?: string,
    error?: Error | unknown,
    data?: Record<string, unknown>
  ): void {
    if (this.shouldLog('error')) {
      console.error(this.format('error', { message, context, error, data }));
    }
  }
}

export const logger = new Logger((process.env.LOG_LEVEL as LogLevel) || 'info');
