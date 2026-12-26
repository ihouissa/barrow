import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { CreateIssueBody, CreateNoteBody } from '@barrow/shared';

/** A photo, or since evidence can be added also a video or a document: `type` tells which. */
export interface QueuedPhoto {
  clientPhotoId: string;
  name: string;
  type: string;
  /** Raw bytes. An ArrayBuffer (not a Blob) stays reliable on iOS Safari and in tests. */
  data: ArrayBuffer;
  uploaded: boolean;
  /** Set when the API refused this file for good (virus, wrong type). The note still goes ahead. */
  failed?: string;
}
/** What somebody said, exactly as the phone recorded it. */
export interface Voice { clientRecordingId: string; type: string; seconds: number; data: ArrayBuffer }
export type QueuedBody = { kind: 'note'; body: CreateNoteBody } | { kind: 'issue'; body: CreateIssueBody };
/** A note or an issue saved on this phone and waiting to be sent. */
export type Queued = QueuedBody & {
  /** Same as body.idempotencyKey. */
  id: string;
  userId: string;
  companyId: string;
  photos: QueuedPhoto[];
  voice?: Voice & { uploaded: boolean };
  /** Something added to a note that is already on the server. `remoteId` is set from the start. */
  evidence?: true;
  /** Videos and documents travel in their own line, so a big one never holds up a note. */
  lane?: 'files';
  /** waiting: will be sent. failed: the API said no, so the person must decide. */
  status: 'waiting' | 'failed';
  /** Id on the server once it exists. Photos may still be on their way. */
  remoteId?: string;
  attempts: number;
  lastError?: string;
  createdAt: string;
};

/** Tokens and routing data mirrored for the service worker (push fetch, background sync). */
export interface SessionMirror {
  accessToken: string;
  refreshToken?: string;
  /** epoch seconds */
  expiresAt: number;
  userId: string;
  companyId: string | null;
}

/** A recording that is not a note yet. Its sound is saved every second, so a call, a locked screen or an empty battery loses at most the last second. */
export interface Draft { id: string; userId: string; companyId: string; siteId: string; noteDate: string; type: string; startedAt: string; seconds: number }

interface Schema extends DBSchema {
  drafts: { key: string; value: Draft };
  /** Sound pieces, key `<draft id>/<number>`. */
  pieces: { key: string; value: ArrayBuffer };
  queue: { key: string; value: Queued };
  kv: { key: string; value: unknown };
}

let dbp: Promise<IDBPDatabase<Schema>> | undefined;
export function db(): Promise<IDBPDatabase<Schema>> {
  dbp ??= openDB<Schema>('barrow-phone', 2, {
    upgrade(d, from) {
      if (from < 1) {
        d.createObjectStore('queue', { keyPath: 'id' });
        d.createObjectStore('kv');
      }
      d.createObjectStore('drafts', { keyPath: 'id' });
      d.createObjectStore('pieces');
    },
    // An older copy of the app in another tab must not block the new one.
    blocking: (_from, _to, e) => { (e.target as IDBDatabase).close(); dbp = undefined; },
  });
  return dbp;
}

export const kvGet = async <T>(key: string): Promise<T | undefined> => (await (await db()).get('kv', key)) as T | undefined;
export const kvSet = async (key: string, value: unknown) => void (await (await db()).put('kv', value, key));
export const kvDel = async (key: string) => void (await (await db()).delete('kv', key));
