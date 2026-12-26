import type { Authenticator } from './auth.js';
import type { Config } from './config.js';
import type { Db } from './db.js';
import type { Scanner } from './services/clamav.js';
import type { Hub } from './services/hub.js';
import type { KeycloakAdmin } from './services/keycloakAdmin.js';
import type { Mailer } from './services/mail.js';
import type { PushSender } from './services/push.js';
import type { Transcriber } from './services/speech.js';
import type { Storage } from './services/storage.js';

export interface Deps {
  config: Config;
  db: Db;
  authn: Authenticator;
  storage: Storage;
  scanner: Scanner;
  mailer: Mailer;
  transcriber: Transcriber;
  /** Wake the speech queue now instead of at its next look. */
  wakeSpeech: () => void;
  push: PushSender;
  hub: Hub;
  kc: KeycloakAdmin;
  log: { info: (m: string) => void; warn: (m: string) => void };
}

declare module 'fastify' {
  interface FastifyInstance {
    deps: Deps;
  }
}
