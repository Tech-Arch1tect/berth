import { isApiError } from '../../api/client';

export function fieldErrorsFromApiError(error: unknown): Record<string, string> {
  if (!isApiError(error)) return {};
  const data = error.data as { error?: { details?: Record<string, string> } } | null;
  return data?.error?.details ?? {};
}

export function codeFromApiError(error: unknown): string | undefined {
  if (!isApiError(error)) return undefined;
  return (error.data as { error?: { code?: string } } | null)?.error?.code;
}

export function messageFromApiError(error: unknown, fallback: string): string {
  if (isApiError(error)) {
    const data = error.data as { error?: { message?: string } } | null;
    const message = data?.error?.message;
    if (typeof message === 'string' && message.trim().length > 0) {
      return message;
    }
  }
  return fallback;
}
