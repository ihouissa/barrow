import { atLeast, type Role } from '@barrow/shared';

export interface SseClient {
  userId: string;
  companyId: string;
  role: Role;
  send: (event: string, data: unknown) => void;
  /** Close the underlying connection. */
  close?: () => void;
}

/** Max concurrent streams per user; the oldest are dropped first. */
export const MAX_STREAMS_PER_USER = 5;

/** Live updates, in process: one API instance. Events carry ids only, never text. */
export class Hub {
  private clients = new Set<SseClient>();
  add(c: SseClient) {
    const mine = [...this.clients].filter((x) => x.userId === c.userId);
    for (const old of mine.slice(0, Math.max(0, mine.length - MAX_STREAMS_PER_USER + 1))) this.drop(old);
    this.clients.add(c);
    return () => this.clients.delete(c);
  }
  private drop(c: SseClient) {
    this.clients.delete(c);
    try { c.close?.(); } catch { /* connection already gone */ }
  }
  /** Close every stream of a user (optionally only for one company) after a role or status change. */
  dropUser(userId: string, companyId?: string) {
    for (const c of [...this.clients]) if (c.userId === userId && (!companyId || c.companyId === companyId)) this.drop(c);
  }
  countForUser(userId: string): number {
    return [...this.clients].filter((c) => c.userId === userId).length;
  }
  /** Returns true if the user had at least one open stream (counts as delivered). */
  toUser(userId: string, event: string, data: unknown): boolean {
    let hit = false;
    for (const c of this.clients) {
      if (c.userId !== userId) continue;
      c.send(event, data);
      hit = true;
    }
    return hit;
  }
  toCompany(companyId: string, minRole: Role, event: string, data: unknown) {
    for (const c of this.clients) if (c.companyId === companyId && atLeast(c.role, minRole)) c.send(event, data);
  }
  get size() {
    return this.clients.size;
  }
}
