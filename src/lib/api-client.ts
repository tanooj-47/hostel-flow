/**
 * Centralized API Client for HostelFlow Frontend
 * Communicates with Next.js App Router API endpoints (/api/*)
 * Automatically includes HTTP-only session cookies and parses standardized ApiResponse payloads.
 */

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  message?: string;
  total?: number;
  unreadCount?: number;
}

export class ApiClientError extends Error {
  public code: string;
  public status: number;
  public details?: unknown;

  constructor(
    message: string,
    code: string,
    status: number,
    details?: unknown
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const url = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: 'include', // Includes HTTP-only session cookie
  });

  const contentType = response.headers.get('content-type');
  const isJson = contentType && contentType.includes('application/json');

  if (!response.ok) {
    let errorCode = 'API_ERROR';
    let errorMessage = `Request failed with status ${response.status}`;
    let errorDetails: unknown = undefined;

    if (isJson) {
      try {
        const errorJson = (await response.json()) as ApiErrorResponse;
        if (errorJson?.error) {
          errorCode = errorJson.error.code || errorCode;
          errorMessage = errorJson.error.message || errorMessage;
          errorDetails = errorJson.error.details;
        }
      } catch {
        // Fall back to default status message
      }
    } else {
      const text = await response.text();
      if (text) errorMessage = text;
    }

    throw new ApiClientError(
      errorMessage,
      errorCode,
      response.status,
      errorDetails
    );
  }

  if (isJson) {
    const json = await response.json();
    return json.data !== undefined ? (json.data as T) : (json as T);
  }

  return (await response.text()) as unknown as T;
}

export const api = {
  get: <T>(endpoint: string, options?: RequestInit) =>
    request<T>(endpoint, { ...options, method: 'GET' }),

  post: <T>(endpoint: string, body?: unknown, options?: RequestInit) =>
    request<T>(endpoint, {
      ...options,
      method: 'POST',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),

  patch: <T>(endpoint: string, body?: unknown, options?: RequestInit) =>
    request<T>(endpoint, {
      ...options,
      method: 'PATCH',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),

  put: <T>(endpoint: string, body?: unknown, options?: RequestInit) =>
    request<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),

  delete: <T>(endpoint: string, options?: RequestInit) =>
    request<T>(endpoint, { ...options, method: 'DELETE' }),
};
