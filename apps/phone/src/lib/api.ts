import {
  chatMessageSchema, chatRoomSchema, issueDetailSchema, issueList, meSchema, myNewsSchema, newsStatsSchema, newsReaderSchema, newsTemplateSchema, newsTopicsBody, noteList, noteSchema, publicSiteSchema, recordingSchema, sitePersonSchema,
  type CreateNewsBody, type JoinRequestBody, type NewsKind, type Settings,
} from '@barrow/shared';
import { z } from 'zod';
import { getAccessToken } from './auth';
import { API_URL } from './config';
import type { Voice } from './db';
import { createHttp, type RequestOptions } from './http';

export const http = createHttp(getAccessToken);

/** The company of the site on screen. Set by the session before any screen asks for data. */
let companyId: string | null = null;
export const setApiCompany = (id: string | null) => { companyId = id; };

/** Links to photos and recordings are paths on the API's own address. */
export const fileLink = (s: string) => (s.startsWith('/') ? `${API_URL}${s}` : s);
const withPhotos = <T extends { photos: { url: string }[] }>(x: T): T => ({ ...x, photos: x.photos.map((p) => ({ ...p, url: fileLink(p.url) })) });
const upload = (path: string, idField: string, id: string, file: Blob, name: string) => {
  const form = new FormData();
  form.append(idField, id); // before the file, or the API cannot read it in time
  form.append('file', file, name);
  return http(path, { method: 'POST', form, companyId });
};
const get = async <S extends z.ZodTypeAny>(schema: S, path: string, query?: RequestOptions['query']): Promise<z.infer<S>> => schema.parse(await http(path, { query, companyId }));
const send = <T = unknown>(method: string, path: string, body?: unknown) => http<T>(path, { method, body, companyId });

export const api = {
  me: async () => meSchema.parse(await http('/v1/me')),
  publicSites: async () => z.array(publicSiteSchema).parse(await http('/v1/sites/public')),
  join: (body: JoinRequestBody) => http('/v1/join-requests', { method: 'POST', body }),
  settings: () => http<Pick<Settings, 'siteContact' | 'emergencyNumber' | 'timeZone'>>('/v1/settings/public', { companyId }),
  people: (siteId: string) => get(z.array(sitePersonSchema), `/v1/sites/${siteId}/people`),

  notes: async (q: RequestOptions['query']) => { const r = await get(noteList, '/v1/notes', q); return { ...r, items: r.items.map(withPhotos) }; },
  note: async (id: string) => withPhotos(await get(noteSchema, `/v1/notes/${id}`)),
  editNote: (id: string, body: unknown) => send('PATCH', `/v1/notes/${id}`, body),
  removeNote: (id: string) => send('DELETE', `/v1/notes/${id}`),
  /** One file with these notes and their photos, for another app. */
  notesFile: (body: { noteIds: string[]; withSound: boolean }) => send<unknown>('POST', '/v1/notes/file', body),
  noteToIssue: (id: string, body: unknown) => send<{ issueId: string }>('POST', `/v1/notes/${id}/issue`, body),

  issues: async (q: RequestOptions['query']) => { const r = await get(issueList, '/v1/issues', q); return { ...r, items: r.items.map(withPhotos) }; },
  issue: async (id: string) => withPhotos(await get(issueDetailSchema, `/v1/issues/${id}`)),
  setOwner: (id: string, ownerUserId: string) => send('POST', `/v1/issues/${id}/owner`, { ownerUserId }),
  setStatus: (id: string, status: 'open' | 'in_progress') => send('POST', `/v1/issues/${id}/status`, { status }),
  comment: (id: string, text: string) => send('POST', `/v1/issues/${id}/comments`, { text }),
  closeIssue: (id: string, body: unknown) => send('POST', `/v1/issues/${id}/close`, body),
  /** `photoId` stays the same on every try, so the API keeps a photo that is sent twice only once. */
  addFixPhoto: (id: string, photoId: string, file: File) => upload(`/v1/issues/${id}/photos?stage=after`, 'clientPhotoId', photoId, file, file.name || 'photo.jpg'),
  addFixVoice: (id: string, v: Voice) => upload(`/v1/issues/${id}/recording?stage=after`, 'clientRecordingId', v.clientRecordingId, new Blob([v.data], { type: v.type }), 'voice'),
  voiceLink: async (id: string) => fileLink((await get(recordingSchema, `/v1/recordings/${id}`)).url),
  saveWords: (id: string, words: string) => send('PATCH', `/v1/recordings/${id}`, { words }),
  retryWords: (id: string) => send('POST', `/v1/recordings/${id}/retry`),

  news: (siteId: string) => get(z.array(myNewsSchema), '/v1/news', { siteId }),
  readNews: (id: string) => send('POST', `/v1/news/${id}/read`),
  sendNews: (body: CreateNewsBody) => send<{ status: string }>('POST', '/v1/news', body),
  newsPolicy: () => http<{ newsApproval: 'none' | 'requires_approval' }>('/v1/console/news-policy', { companyId }),
  newsTemplates: () => get(z.array(newsTemplateSchema), '/v1/news-templates'),
  newsStats: (siteId: string) => get(z.array(newsStatsSchema), '/v1/console/news', { siteId, limit: 20 }),
  readers: (id: string) => get(z.array(newsReaderSchema), `/v1/console/news/${id}/readers`),
  topics: () => get(newsTopicsBody, '/v1/me/news-topics'),
  setTopics: (topics: NewsKind[] | null) => send('PUT', '/v1/me/news-topics', { topics }),

  rooms: () => get(z.array(chatRoomSchema), '/v1/chat/rooms'),
  messages: (room: string, q: RequestOptions['query']) => get(z.array(chatMessageSchema), `/v1/chat/rooms/${room}/messages`, q),
  say: (room: string, body: string) => send('POST', `/v1/chat/rooms/${room}/messages`, { body }),
  unsay: (id: string) => send('DELETE', `/v1/chat/messages/${id}`),

  streamTicket: () => http<{ ticket: string }>('/v1/stream/ticket', { method: 'POST', companyId }),
  pushKey: () => http<{ publicKey: string }>('/v1/push/key'),
  pushSubscribe: (sub: unknown) => http('/v1/push/subscriptions', { method: 'POST', body: sub }),
  pushUnsubscribe: (endpoint: string) => http('/v1/push/subscriptions', { method: 'DELETE', body: { endpoint } }),
};
