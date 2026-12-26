import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import webpush from 'web-push';
import type { Config } from '../config.js';

export interface PushSub {
  endpoint: string;
  p256dh: string;
  auth: string;
}
export interface PushSender {
  publicKey: string;
  /** Ping-then-fetch: the payload carries only an opaque news id. Returns 'gone' when the subscription is dead. */
  ping(sub: PushSub, newsId: string, urgent: boolean): Promise<'sent' | 'gone' | 'failed'>;
}

function loadVapid(c: Config): { publicKey: string; privateKey: string } {
  if (c.VAPID_PUBLIC_KEY && c.VAPID_PRIVATE_KEY) return { publicKey: c.VAPID_PUBLIC_KEY, privateKey: c.VAPID_PRIVATE_KEY };
  const dir = join(dirname(fileURLToPath(import.meta.url)), '../../.data');
  const file = join(dir, 'vapid.json');
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const keys = webpush.generateVAPIDKeys();
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify(keys), { mode: 0o600 });
  return keys;
}

export function createPushSender(c: Config): PushSender {
  const keys = loadVapid(c);
  webpush.setVapidDetails(c.VAPID_SUBJECT, keys.publicKey, keys.privateKey);
  return {
    publicKey: keys.publicKey,
    async ping(sub, newsId, urgent) {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify({ t: 'news', id: newsId }), {
          TTL: 300,
          urgency: urgent ? 'high' : 'normal',
          timeout: 5000,
        });
        return 'sent';
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        return code === 404 || code === 410 ? 'gone' : 'failed';
      }
    },
  };
}
