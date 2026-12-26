import { API_URL } from '../config';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

type TokenSource = { getToken: () => Promise<string | null>; onUnauthorized: () => void };
let tokens: TokenSource = { getToken: async () => null, onUnauthorized: () => undefined };
let companyId: string | null = null;

export const configureApi = (t: TokenSource) => {
  tokens = t;
};
export const setApiCompany = (id: string | null) => {
  companyId = id;
};

export interface RequestOptions {
  method?: string;
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  /** Send no X-Company-Id (platform and identity calls). */
  noCompany?: boolean;
  signal?: AbortSignal;
}

export function buildUrl(path: string, query?: RequestOptions['query']) {
  const url = new URL(path, API_URL);
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  return url.toString();
}

export async function apiRaw(path: string, opts: RequestOptions = {}): Promise<Response> {
  const token = await tokens.getToken();
  const headers: Record<string, string> = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (companyId && !opts.noCompany) headers['x-company-id'] = companyId;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(buildUrl(path, opts.query), {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    signal: opts.signal,
  });
  if (!res.ok) {
    if (res.status === 401) tokens.onUnauthorized();
    const j = (await res.json().catch(() => null)) as { error?: string; message?: string; details?: unknown } | null;
    throw new ApiError(res.status, j?.error ?? 'error', j?.message ?? `Request failed (${res.status})`, j?.details);
  }
  return res;
}

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const res = await apiRaw(path, opts);
  return (await res.json()) as T;
}

/** Fetch a file with auth and hand it to the browser as a download. */
export async function downloadFile(path: string, filename: string, opts: RequestOptions = {}) {
  const blob = await (await apiRaw(path, opts)).blob();
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/** Links to photos and recordings are paths on the API's own address. */
export const photoUrl = (path: string) => (path.startsWith('/') ? `${API_URL}${path}` : path);

export const messageOf = (e: unknown) => (e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Something went wrong');
