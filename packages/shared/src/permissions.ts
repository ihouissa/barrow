import type { Role } from './taxonomy.js';

const RANK: Record<Role, number> = { subcontractor: 0, worker: 1, supervisor: 2, manager: 3 };

/** True if `role` is at least `min` in the order subcontractor < worker < supervisor < manager. */
export function atLeast(role: Role, min: Role): boolean {
  return RANK[role] >= RANK[min];
}

/** The lowest role for each action. The API guards and both apps read this table. Row-level security repeats the reading rules in the database. */
export const PERMISSIONS = {
  'note.create': 'subcontractor',
  'note.crewOnly': 'worker',
  'issue.create': 'subcontractor',
  'issue.seeAll': 'supervisor',
  'issue.manage': 'supervisor',
  'note.toIssue': 'supervisor',
  /** Save notes of other people as a file. Everybody may do this with their own notes. */
  'note.saveAnyAsFile': 'supervisor',
  'news.read': 'subcontractor',
  'news.send': 'supervisor',
  'news.approve': 'manager',
  'chat.take_part': 'subcontractor',
  'chat.share_issue': 'supervisor',
  'console.use': 'supervisor',
  'numbers.read': 'supervisor',
  'company.manage': 'manager',
} as const satisfies Record<string, Role>;
export type Permission = keyof typeof PERMISSIONS;
export const can = (role: Role, p: Permission) => atLeast(role, PERMISSIONS[p]);

/** The console is for the people who run the site. Everybody else uses the phone app. */
export const isConsoleRole = (r: Role) => can(r, 'console.use');
/** Site managers can remove people and export everything, so they must use two-step sign-in (enforced by Keycloak). */
export const needsTwoStep = (r: Role) => r === 'manager';
