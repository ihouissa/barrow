import { createHmac, timingSafeEqual } from 'node:crypto';

const mac = (secret: string, payload: string) => createHmac('sha256', secret).update(payload).digest('base64url');

export function signToken(secret: string, payload: Record<string, unknown>, ttlSeconds: number): string {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds })).toString('base64url');
  return `${body}.${mac(secret, body)}`;
}

export function verifyToken<T extends Record<string, unknown>>(secret: string, token: string): T | null {
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expect = mac(secret, body);
  if (sig.length !== expect.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
  const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T & { exp: number };
  return data.exp > Date.now() / 1000 ? data : null;
}

export function signQuery(secret: string, payload: string): string {
  return mac(secret, payload);
}
export function checkQuery(secret: string, payload: string, sig: string): boolean {
  const expect = mac(secret, payload);
  return sig.length === expect.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expect));
}
