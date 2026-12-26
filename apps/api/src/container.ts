import { Authenticator, createKeycloakVerifier, type TokenVerifier } from './auth.js';
import type { Config } from './config.js';
import { createDb } from './db.js';
import type { Deps } from './deps.js';
import { ClamdScanner, type Scanner } from './services/clamav.js';
import { Hub } from './services/hub.js';
import { createKeycloakAdmin } from './services/keycloakAdmin.js';
import { createMailer, type Mailer } from './services/mail.js';
import { createPushSender } from './services/push.js';
import { createWhisper, type Transcriber } from './services/speech.js';
import { createS3Storage, type Storage } from './services/storage.js';

export interface Overrides {
  verifyToken?: TokenVerifier;
  storage?: Storage;
  scanner?: Scanner;
  mailer?: Mailer;
  transcriber?: Transcriber;
}

/** Wire real services; tests may override token verification etc. */
export function createDeps(config: Config, o: Overrides = {}): Deps {
  const db = createDb(config.DATABASE_URL);
  const log = { info: (m: string) => console.log(m), warn: (m: string) => console.warn(m) };
  return {
    config,
    db,
    authn: new Authenticator(db, o.verifyToken ?? createKeycloakVerifier(config)),
    storage: o.storage ?? createS3Storage(config),
    scanner: o.scanner ?? new ClamdScanner(config.CLAMAV_HOST, config.CLAMAV_PORT),
    transcriber: o.transcriber ?? createWhisper(config.VOICE_URL, config.VOICE_LANGUAGE_URL),
    wakeSpeech: () => undefined,
    mailer: o.mailer ?? createMailer(config),
    push: createPushSender(config),
    hub: new Hub(),
    kc: createKeycloakAdmin(config, log.warn),
    log,
  };
}
