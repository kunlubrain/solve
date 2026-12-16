import { mockApiRequest, mockGetStorageUrl, mockUploadFile } from './mockApi';

const TOKEN_STORAGE_KEY = 'solve_auth_token';
export const IS_MOCK_API = import.meta.env.VITE_USE_MOCK_API === 'true';

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setAuthToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  if (IS_MOCK_API) {
    return mockApiRequest<T>(path, options, token);
  }
  const headers = new Headers(options.headers ?? {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data?.error?.message ?? `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export async function uploadFile(file: File, purpose?: string): Promise<{
  key: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
}> {
  if (IS_MOCK_API) {
    return mockUploadFile(file, purpose);
  }
  const form = new FormData();
  form.append('file', file);
  if (purpose) {
    form.append('purpose', purpose);
  }
  return apiRequest('/storage/upload', {
    method: 'POST',
    body: form,
  });
}

export function getStorageUrl(key: string): string {
  if (IS_MOCK_API) {
    return mockGetStorageUrl(key);
  }
  return `/api/storage/${key}`;
}
