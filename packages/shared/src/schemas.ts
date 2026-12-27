import { z } from 'zod';
import {
  COMPANY_TYPES, ISSUE_KINDS, ISSUE_STATUSES, MEMBERSHIP_STATUSES, NEWS_APPROVAL_POLICIES, NEWS_KINDS, NEWS_STATUSES, NOTES_FILE_LIMITS, NOTE_VISIBILITIES, OUTCOMES, PHOTO_STAGES, PRIORITIES, RECORDING_STATES, ROLES, SITE_STATUSES,
} from './taxonomy.js';

export const uuid = z.string().uuid();
export const isoDate = z.string().datetime({ offset: true });
/** A calendar day such as 2026-03-14, in the company's own time zone. */
export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => { const t = new Date(`${d}T00:00:00Z`); return !Number.isNaN(t.getTime()) && t.toISOString().startsWith(d); }, 'Not a real date');
const flag = z.enum(['true', 'false']).transform((v) => v === 'true');

// ---------- common ----------
export const errorSchema = z.object({ error: z.string(), message: z.string(), details: z.unknown().optional() });
export const okSchema = z.object({ ok: z.literal(true) });
const paging = { limit: z.coerce.number().int().min(1).max(100).default(30), offset: z.coerce.number().int().min(0).default(0) };

export const roleSchema = z.enum(ROLES);
const gps = { lat: z.number().min(-90).max(90).nullable().default(null), lng: z.number().min(-180).max(180).nullable().default(null) };
/** Every item made on a phone carries these, so sending it twice never makes two. */
const fromPhone = { idempotencyKey: uuid, clientCreatedAt: isoDate };

// ---------- people and sites ----------
export const joinRequestBody = z.object({
  siteId: uuid,
  fullName: z.string().trim().min(2).max(120),
  employer: z.string().trim().min(1).max(160),
  trade: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(3).max(160),
});
export type JoinRequestBody = z.infer<typeof joinRequestBody>;
export const publicSiteSchema = z.object({ siteId: uuid, siteName: z.string(), companyId: uuid, companyName: z.string() });

export const areaSchema = z.object({ id: uuid, name: z.string() });
export const siteSchema = z.object({
  id: uuid, companyId: uuid, companyName: z.string(), name: z.string(), address: z.string(), lat: z.number().nullable(), lng: z.number().nullable(),
  status: z.enum(SITE_STATUSES), areas: z.array(areaSchema),
});
export type Site = z.infer<typeof siteSchema>;
export const siteBody = z.object({ name: z.string().trim().min(2).max(120), address: z.string().trim().max(240).default(''), status: z.enum(SITE_STATUSES).default('active'), ...gps });
export const areaBody = z.object({ name: z.string().trim().min(1).max(80) });
export const sitePersonSchema = z.object({ userId: uuid, name: z.string(), role: roleSchema, employer: z.string().nullable(), trade: z.string().nullable() });

export const membershipSchema = z.object({ id: uuid, companyId: uuid, companyName: z.string(), role: roleSchema, status: z.enum(MEMBERSHIP_STATUSES), sites: z.array(siteSchema) });
export const meSchema = z.object({
  user: z.object({ id: uuid, email: z.string().nullable(), displayName: z.string().nullable(), isPlatformAdmin: z.boolean() }),
  memberships: z.array(membershipSchema),
  /** Sites this person asked to join and is still waiting for, or was turned down from. */
  requests: z.array(z.object({ siteId: uuid, siteName: z.string(), companyName: z.string(), status: z.enum(['pending', 'rejected']) })),
});
export type Me = z.infer<typeof meSchema>;

// ---------- photos ----------
export const photoSchema = z.object({ id: uuid, stage: z.enum(PHOTO_STAGES), url: z.string(), createdAt: isoDate });
export type Photo = z.infer<typeof photoSchema>;

// ---------- evidence: videos and documents ----------
export const evidenceSchema = z.object({ id: uuid, kind: z.enum(['video', 'document']), name: z.string(), bytes: z.number().int(), seconds: z.number().nullable(), url: z.string(), posterUrl: z.string().nullable(), createdAt: isoDate });
export type Evidence = z.infer<typeof evidenceSchema>;

// ---------- recordings ----------
export const recordingSchema = z.object({
  id: uuid, stage: z.enum(PHOTO_STAGES), url: z.string(), seconds: z.number(), state: z.enum(RECORDING_STATES),
  /** What was said. Written by the computer until `editedBy` is set. */
  words: z.string(), language: z.string().nullable(), editedBy: z.string().nullable(), createdAt: isoDate,
});
export type Recording = z.infer<typeof recordingSchema>;
export const editWordsBody = z.object({ words: z.string().trim().max(6000) });
/** What somebody typed and what somebody said, as one text: for lists, search results and chat. */
export const allWords = (text: string, recording?: { words: string } | null) => [text, recording?.words].filter(Boolean).join('\n');

// ---------- notes ----------
export const createNoteBody = z.object({
  ...fromPhone,
  siteId: uuid,
  areaId: uuid.nullable().default(null),
  /** The day the note is about. Usually today. */
  noteDate: day,
  text: z.string().trim().max(4000).default(''),
  /** Lets a note be only photos or only a recording: they are uploaded straight after. */
  hasPhotos: z.boolean().default(false),
  hasVoice: z.boolean().default(false),
  visibility: z.enum(NOTE_VISIBILITIES).default('site'),
  ...gps,
}).refine((b) => b.text.length > 0 || b.hasPhotos || b.hasVoice, { message: 'Say or write something, or add a photo', path: ['text'] });
export type CreateNoteBody = z.infer<typeof createNoteBody>;
export const editNoteBody = z.object({ text: z.string().trim().max(4000), areaId: uuid.nullable(), noteDate: day, visibility: z.enum(NOTE_VISIBILITIES) }).partial().refine((b) => Object.keys(b).length > 0, 'Nothing to change');
export const noteSchema = z.object({
  id: uuid, siteId: uuid, siteName: z.string(), areaId: uuid.nullable(), areaName: z.string().nullable(), noteDate: day, text: z.string(), visibility: z.enum(NOTE_VISIBILITIES),
  authorUserId: uuid, authorName: z.string(), authorEmployer: z.string().nullable(), lat: z.number().nullable(), lng: z.number().nullable(), photos: z.array(photoSchema), files: z.array(evidenceSchema), recording: recordingSchema.nullable(),
  /** Set when the note was turned into an issue that the reader may open. */
  issueId: uuid.nullable(), editedAt: isoDate.nullable(), createdAt: isoDate,
});
export type Note = z.infer<typeof noteSchema>;
export const noteQuery = z.object({
  siteId: uuid.optional(), areaId: uuid.optional(), authorId: z.union([uuid, z.literal('me')]).optional(), q: z.string().trim().max(120).optional(),
  from: day.optional(), to: day.optional(), hasPhotos: flag.optional(), ...paging,
});
export const noteList = z.object({ total: z.number().int(), items: z.array(noteSchema) });
export const createNoteResponse = z.object({ duplicate: z.boolean(), note: noteSchema });
export const notesFileBody = z.object({ noteIds: z.array(uuid).min(1).max(NOTES_FILE_LIMITS.maxNotes).refine((a) => new Set(a).size === a.length, 'The same note twice'), withSound: z.boolean().default(false) });
export const noteToIssueBody = z.object({ kind: z.enum(ISSUE_KINDS), priority: z.enum(PRIORITIES).default('normal'), ownerUserId: uuid.nullable().default(null) });

// ---------- issues ----------
export const createIssueBody = z.object({
  ...fromPhone, siteId: uuid, areaId: uuid.nullable().default(null), kind: z.enum(ISSUE_KINDS), priority: z.enum(PRIORITIES).default('normal'), text: z.string().trim().max(4000).default(''),
  /** The person said it instead of writing it. The recording is uploaded straight after. */
  hasVoice: z.boolean().default(false), ...gps,
}).refine((b) => b.text.length > 0 || b.hasVoice, { message: 'Say or write what you saw', path: ['text'] });
export type CreateIssueBody = z.infer<typeof createIssueBody>;
export const issueSchema = z.object({
  id: uuid, siteId: uuid, siteName: z.string(), areaId: uuid.nullable(), areaName: z.string().nullable(), kind: z.enum(ISSUE_KINDS), priority: z.enum(PRIORITIES), status: z.enum(ISSUE_STATUSES), text: z.string(),
  reporterUserId: uuid, reporterName: z.string(), ownerUserId: uuid.nullable(), ownerName: z.string().nullable(), noteId: uuid.nullable(), photos: z.array(photoSchema), files: z.array(evidenceSchema), recordings: z.array(recordingSchema),
  outcome: z.enum(OUTCOMES).nullable(), doneNote: z.string().nullable(), closedByName: z.string().nullable(), closedAt: isoDate.nullable(), createdAt: isoDate, updatedAt: isoDate,
});
export type Issue = z.infer<typeof issueSchema>;
export const issueEventSchema = z.object({ id: uuid, type: z.enum(['reported', 'from_note', 'owner', 'status', 'comment', 'closed', 'shared']), actorName: z.string().nullable(), data: z.record(z.string(), z.unknown()), createdAt: isoDate });
export const issueDetailSchema = issueSchema.extend({ lat: z.number().nullable(), lng: z.number().nullable(), reporterEmployer: z.string().nullable(), reporterPhone: z.string().nullable(), events: z.array(issueEventSchema) });
export type IssueDetail = z.infer<typeof issueDetailSchema>;
export const issueQuery = z.object({
  siteId: uuid.optional(), status: z.enum(ISSUE_STATUSES).optional(), openOnly: flag.optional(), kind: z.enum(ISSUE_KINDS).optional(), priority: z.enum(PRIORITIES).optional(),
  owner: z.union([uuid, z.literal('me'), z.literal('none')]).optional(), q: z.string().trim().max(120).optional(),
  sort: z.enum(['newest', 'oldest', 'priority']).default('newest'), ...paging,
});
export const issueList = z.object({ total: z.number().int(), items: z.array(issueSchema) });
export const createIssueResponse = z.object({ duplicate: z.boolean(), issue: issueSchema });
export const ownerBody = z.object({ ownerUserId: uuid });
export const statusBody = z.object({ status: z.enum(['open', 'in_progress']) });
export const commentBody = z.object({ text: z.string().trim().min(1).max(2000) });
/** `doneNote` may be empty only when a recording of the fix (stage "after") is already on the issue. */
export const closeBody = z.object({ outcome: z.enum(OUTCOMES), doneNote: z.string().trim().max(1000).default('') });

// ---------- site news ----------
const newsFields = {
  /** null = every site of the company. */
  siteId: uuid.nullable(),
  kind: z.enum(NEWS_KINDS), urgent: z.boolean().default(false), title: z.string().trim().min(1).max(120), body: z.string().trim().min(1).max(2000),
  /** When the thing happens (the lift, the pour). null = nothing to put on the day sheet. */
  happensAt: isoDate.nullable().default(null),
  /** Also send to subcontractors on the site. */
  includeSubcontractors: z.boolean().default(true),
};
export const createNewsBody = z.object(newsFields);
export type CreateNewsBody = z.infer<typeof createNewsBody>;
export const newsSchema = z.object({
  id: uuid, siteId: uuid.nullable(), siteName: z.string().nullable(), kind: z.enum(NEWS_KINDS), urgent: z.boolean(), title: z.string(), body: z.string(), happensAt: isoDate.nullable(),
  status: z.enum(NEWS_STATUSES), createdByName: z.string().nullable(), createdAt: isoDate, sentAt: isoDate.nullable(),
});
export const myNewsSchema = newsSchema.extend({ readAt: isoDate.nullable() });
export type MyNews = z.infer<typeof myNewsSchema>;
export const newsStatsSchema = newsSchema.extend({ includeSubcontractors: z.boolean(), sentTo: z.number().int(), read: z.number().int() });
export type NewsStats = z.infer<typeof newsStatsSchema>;
export const newsReaderSchema = z.object({ userId: uuid, name: z.string(), employer: z.string().nullable(), role: roleSchema, deliveredAt: isoDate.nullable(), readAt: isoDate.nullable() });
export const newsTemplateBody = z.object({ name: z.string().trim().min(1).max(80), kind: z.enum(NEWS_KINDS), title: newsFields.title, body: newsFields.body, urgent: z.boolean().default(false) });
export const newsTemplateSchema = newsTemplateBody.extend({ id: uuid });
export type NewsTemplate = z.infer<typeof newsTemplateSchema>;
/** null = tell me about everything. Urgent news ignores this. */
export const newsTopicsBody = z.object({ topics: z.array(z.enum(NEWS_KINDS)).nullable() });
export const pushSubscriptionBody = z.object({ endpoint: z.string().url(), keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }), userAgent: z.string().max(300).optional() });

// ---------- site chat ----------
export const chatRoomSchema = z.object({
  id: uuid, name: z.string(), siteId: uuid, hostCompanyId: uuid, companies: z.array(z.object({ companyId: uuid, name: z.string(), joined: z.boolean() })),
  last: z.object({ authorName: z.string(), body: z.string(), at: isoDate }).nullable(),
});
export type ChatRoom = z.infer<typeof chatRoomSchema>;
export const chatMessageSchema = z.object({
  id: uuid, kind: z.enum(['message', 'issue']), authorUserId: uuid.nullable(), authorName: z.string(), companyId: uuid, companyName: z.string(), body: z.string(), data: z.record(z.string(), z.unknown()), removed: z.boolean(), createdAt: isoDate,
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;
export const chatPostBody = z.object({ body: z.string().trim().min(1).max(2000) });
export const chatShareBody = z.object({ issueId: uuid, note: z.string().trim().max(500).default('') });
export const chatRoomBody = z.object({ siteId: uuid, name: z.string().trim().min(2).max(120), companyIds: z.array(uuid).min(1).max(30) });

// ---------- company management ----------
export const approveJoinBody = z.object({ role: roleSchema.default('worker') });
export const updateMemberBody = z.object({ role: roleSchema.optional(), status: z.enum(['active', 'suspended']).optional() });
export const timeZone = z.string().max(60).refine((tz) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } }, 'Unknown time zone');
export const settingsSchema = z.object({
  newsApproval: z.enum(NEWS_APPROVAL_POLICIES),
  /** Who to call about the app or the site. Shown in the phone app. */
  siteContact: z.string().trim().max(300).nullable(),
  emergencyNumber: z.string().trim().regex(/^[0-9+ ]{2,20}$/),
  timeZone,
});
export type Settings = z.infer<typeof settingsSchema>;
export const DEFAULT_SETTINGS: Settings = { newsApproval: 'none', siteContact: null, emergencyNumber: '111', timeZone: 'Pacific/Auckland' };
export const companyBody = z.object({ name: z.string().trim().min(2).max(120), slug: z.string().trim().regex(/^[a-z0-9-]{2,40}$/), type: z.enum(COMPANY_TYPES) });
export const addMemberBody = z.object({ email: z.string().email(), role: roleSchema });
export const deleteCompanyBody = z.object({ confirmName: z.string() });

// ---------- numbers ----------
export const numbersQuery = z.object({ weeks: z.coerce.number().int().min(1).max(26).default(8), siteId: uuid.optional() });
export const numbersSchema = z.object({
  weeks: z.array(z.object({ weekStart: isoDate, notes: z.number().int(), issuesOpened: z.number().int(), issuesClosed: z.number().int() })),
  openByKind: z.array(z.object({ kind: z.enum(ISSUE_KINDS), open: z.number().int() })),
  /** Hours from report to first action, and days from report to closed. Middle value, so one old issue does not hide the rest. */
  hoursToFirstAction: z.number().nullable(), daysToClose: z.number().nullable(), newsReadShare: z.number().nullable(),
});

// ---------- change log ----------
export const auditRowSchema = z.object({
  seq: z.number().int(), action: z.string(), actorUserId: uuid.nullable(), actorName: z.string().nullable(), actorRole: z.string().nullable(), targetType: z.string().nullable(), targetId: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()), createdAt: isoDate, hash: z.string(),
});
export const auditQuery = z.object({
  action: z.string().max(80).optional(), actorUserId: uuid.optional(), from: isoDate.optional(), to: isoDate.optional(), limit: z.coerce.number().int().min(1).max(500).default(100), offset: z.coerce.number().int().min(0).default(0),
});
export const auditVerifySchema = z.object({ ok: z.boolean(), rowsChecked: z.number().int(), brokenAtSeq: z.number().int().nullable(), headHash: z.string().nullable() });
