/**
 * Typed API client for NEXORA backend.
 * Holds the session Bearer token strictly in memory (never localStorage/sessionStorage).
 */

const API_BASE_URL = ((import.meta as any).env?.VITE_API_BASE_URL || '').replace(/\\/+$/, '');\n\nfunction apiUrl(path: string): string {\n  if (/^https?:\\/\\//i.test(path)) return path;\n  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;\n}\n\nlet memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T = any>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (memoryToken) {
    headers['Authorization'] = `Bearer ${memoryToken}`;
  }

  const res = await fetch(apiUrl(url), {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    if (contentType.includes('application/json')) {
      try {
        const data = await res.json();
        msg = data.error || data.detail || msg;
      } catch {}
    }
    throw new ApiError(msg, res.status);
  }
  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}

export async function downloadAuthedCSV(path: string, filename: string): Promise<void> {
  const headers: Record<string, string> = {};
  if (memoryToken) headers['Authorization'] = `Bearer ${memoryToken}`;
  const res = await fetch(apiUrl(path), { headers });
  if (!res.ok) {
    throw new ApiError(`Export failed (${res.status})`, res.status);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
