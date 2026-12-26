import { API_URL } from './config';

/** Error with the HTTP status and the API's error code. */
export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

/** True when it is safe to retry later: network failure, 5xx, 408, 429. */
export function isRetryable(err: unknown): boolean {
  if (err instanceof HttpError) return err.status >= 500 || err.status === 408 || err.status === 429;
  return true;
}

export type TokenProvider = () => Promise<string | null>;

export interface RequestOptions {
  method?: string;
  body?: unknown;
  form?: FormData;
  companyId?: string | null;
  query?: Record<string, string | number | boolean | null | undefined>;
  signal?: AbortSignal;
}

/** Framework-free JSON client. Used by the app and by the service worker. */
export function createHttp(getToken: TokenProvider, base = API_URL) {
  return async function http<T>(path: string, opts: RequestOptions = {}): Promise<T> {
    const token = await getToken();
    const headers: Record<string, string> = { accept: 'application/json' };
    if (token) headers.authorization = `Bearer ${token}`;
    if (opts.companyId) headers['x-company-id'] = opts.companyId;
    let body: BodyInit | undefined;
    if (opts.form) body = opts.form;
    else if (opts.body !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(opts.body);
    } else if (opts.method && opts.method !== 'GET') {
      headers['content-type'] = 'application/json';
    }
    const qs = opts.query ? '?' + new URLSearchParams(Object.entries(opts.query).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)])).toString() : '';
    const res = await fetch(`${base}${path}${qs}`, { method: opts.method ?? 'GET', headers, body, signal: opts.signal });
    if (!res.ok) {
      let payload: { error?: string; message?: string; details?: unknown } = {};
      try {
        payload = await res.json();
      } catch {
        /* non-JSON error body */
      }
      throw new HttpError(res.status, payload.error ?? 'http_error', payload.message ?? res.statusText, payload.details);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  };
}
export type Http = ReturnType<typeof createHttp>;
