import { config } from '@/lib/config';

export class ApiError extends Error {
  statusCode: number;
  details?: unknown;

  constructor(message: string, statusCode: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

/**
 * Standard typed API client that communicates with VoiceSakhi backend REST APIs.
 * Automatically injects the Supabase Auth Bearer token.
 */
export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const url = `${config.apiUrl}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
    });
  } catch (err: any) {
    if (err.name === 'TypeError' || err.message === 'Failed to fetch') {
      throw new ApiError(
        'Unable to connect to the VoiceSakhi backend server (connection refused or CORS rejected). Please verify that the backend is running.',
        0,
        { originalError: err.message, url }
      );
    }
    throw err;
  }

  let data: any;
  try {
    data = await response.json();
  } catch {
    throw new ApiError(`Failed to parse response from server (${response.status})`, response.status);
  }

  if (!response.ok) {
    const errorMessage = data?.message || `Request failed with status ${response.status}`;
    throw new ApiError(errorMessage, response.status, data?.errors || data?.details);
  }

  return data;
}
