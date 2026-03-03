export const API_BASE = process.env.NEXT_PUBLIC_API_URL || '';
export const API_INTERNAL_URL = process.env.API_INTERNAL_URL || API_BASE;

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export function internalApiUrl(path: string): string {
  return `${API_INTERNAL_URL}${path}`;
}

export async function apiFetch<T = any>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(apiUrl(path), {
    credentials: 'include',
    ...init,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw Object.assign(new Error(data.error || `API error ${res.status}`), {
      status: res.status,
      data,
    });
  }
  return res.json();
}
