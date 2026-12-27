// The words Barrow uses. Labels live here too, so the phone app, the console and emails always say the same thing.

export const ISSUE_KINDS = ['hazard', 'near_miss', 'injury', 'damage', 'theft', 'delivery', 'defect'] as const;
export type IssueKind = (typeof ISSUE_KINDS)[number];
export const ISSUE_KIND_LABELS: Record<IssueKind, string> = {
  hazard: 'Hazard',
  near_miss: 'Near miss',
  injury: 'Injury',
  damage: 'Damage',
  theft: 'Theft or trespass',
  delivery: 'Delivery problem',
  defect: 'Defect',
};

export const PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABELS: Record<Priority, string> = { low: 'Can wait', normal: 'This week', high: 'Today', urgent: 'Stop work' };

export const ISSUE_STATUSES = ['open', 'in_progress', 'closed'] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

export const OUTCOMES = ['fixed', 'made_safe', 'replaced', 'passed_on', 'no_action'] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const OUTCOME_LABELS: Record<Outcome, string> = {
  fixed: 'Fixed',
  made_safe: 'Made safe',
  replaced: 'Replaced',
  passed_on: 'Passed to someone else',
  no_action: 'Nothing needed',
};

export const NEWS_KINDS = ['crane_lift', 'road_closure', 'concrete_pour', 'weather', 'toolbox_talk', 'delivery', 'general'] as const;
export type NewsKind = (typeof NEWS_KINDS)[number];
export const NEWS_KIND_LABELS: Record<NewsKind, string> = {
  crane_lift: 'Crane lift',
  road_closure: 'Road or gate closed',
  concrete_pour: 'Concrete pour',
  weather: 'Weather',
  toolbox_talk: 'Toolbox talk',
  delivery: 'Delivery',
  general: 'General',
};
export const NEWS_STATUSES = ['pending_approval', 'sent', 'rejected'] as const;
export type NewsStatus = (typeof NEWS_STATUSES)[number];
export const NEWS_APPROVAL_POLICIES = ['none', 'requires_approval'] as const;
export type NewsApprovalPolicy = (typeof NEWS_APPROVAL_POLICIES)[number];

/** Who can see a note: everybody on the site, or only the company's own crew (hidden from subcontractors). */
export const NOTE_VISIBILITIES = ['site', 'crew'] as const;
export type NoteVisibility = (typeof NOTE_VISIBILITIES)[number];

export const ROLES = ['subcontractor', 'worker', 'supervisor', 'manager'] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABELS: Record<Role, string> = { subcontractor: 'Subcontractor', worker: 'Worker', supervisor: 'Supervisor', manager: 'Site manager' };

export const MEMBERSHIP_STATUSES = ['pending', 'active', 'rejected', 'suspended'] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const COMPANY_TYPES = ['main_contractor', 'subcontractor'] as const;
export type CompanyType = (typeof COMPANY_TYPES)[number];
export const COMPANY_TYPE_LABELS: Record<CompanyType, string> = { main_contractor: 'Main contractor', subcontractor: 'Subcontractor' };

export const SITE_STATUSES = ['active', 'finished'] as const;
export type SiteStatus = (typeof SITE_STATUSES)[number];

/** Photos on an issue show either the problem or the finished fix. */
export const PHOTO_STAGES = ['before', 'after'] as const;
export type PhotoStage = (typeof PHOTO_STAGES)[number];
/** What happens to a recording: it waits, is written down, and ends with words, with nothing, or with a failure. The sound itself is always kept. */
export const RECORDING_STATES = ['waiting', 'working', 'ready', 'silent', 'failed'] as const;
export type RecordingState = (typeof RECORDING_STATES)[number];
export const RECORDING_LIMITS = { maxSeconds: 180, warnSeconds: 150, maxBytes: 10 * 1024 * 1024 } as const;
/** Videos and documents on a note. A phone makes about 60 to 130 MB for a minute in full HD. */
export const FILE_LIMITS = { maxPerItem: 5, maxBytes: 90 * 1024 * 1024, maxVideoSeconds: 180 } as const;
/** Notes that a person saves as one file for another app. The size is before the photos become text, which makes them a third larger. */
export const NOTES_FILE_LIMITS = { maxNotes: 20, maxBytes: 40 * 1024 * 1024, photoSide: 2000 } as const;
export const PHOTO_LIMITS = { maxPerItem: 5, maxBytes: 10 * 1024 * 1024, mimeTypes: ['image/jpeg', 'image/png', 'image/webp'] } as const;
