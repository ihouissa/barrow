import { createRemoteJWKSet, jwtVerify } from 'jose';
import { sql } from 'kysely';
import type { FastifyRequest, onRequestAsyncHookHandler } from 'fastify';
import { atLeast, needsTwoStep, type MembershipStatus, type Role } from '@barrow/shared';
import type { Config } from './config.js';
import { withContext, type Db, type DbContext } from './db.js';
import { AppError, forbidden } from './errors.js';
import type { Actor } from './services/audit.js';

export interface TokenClaims {
  sub: string;
  email?: string;
  name?: string;
  azp?: string;
}
export type TokenVerifier = (token: string) => Promise<TokenClaims>;

/**
 * Validates Keycloak access tokens against the realm JWKS. The issuer host varies by how the client reached
 * Keycloak (localhost, Tailscale IP), so trust rests on the signature plus realm path and authorised party.
 */
export function createKeycloakVerifier(c: Config): TokenVerifier {
  const jwks = createRemoteJWKSet(new URL(`${c.KEYCLOAK_URL}/realms/${c.KEYCLOAK_REALM}/protocol/openid-connect/certs`));
  const allowed = new Set(c.KEYCLOAK_ALLOWED_CLIENTS.split(',').map((s) => s.trim()));
  return async (token) => {
    const { payload } = await jwtVerify(token, jwks, { algorithms: ['RS256'] });
    if (typeof payload.iss !== 'string' || !payload.iss.endsWith(`/realms/${c.KEYCLOAK_REALM}`)) throw new Error('bad issuer');
    if (!payload.azp || !allowed.has(String(payload.azp))) throw new Error('client not allowed');
    // Keycloak signs ID, refresh and offline tokens with the same key and the same azp: only access tokens (typ Bearer) are valid here.
    if (payload.typ !== 'Bearer') throw new Error('not an access token');
    if (!payload.sub) throw new Error('no sub');
    return { sub: payload.sub, email: payload.email as string | undefined, name: payload.name as string | undefined, azp: String(payload.azp) };
  };
}

export interface MembershipInfo {
  id: string;
  companyId: string;
  companyName: string;
  role: Role;
  status: MembershipStatus;
  fullName: string;
  employer: string | null;
}
export interface AuthInfo {
  userId: string;
  email: string | null;
  displayName: string | null;
  isPlatformAdmin: boolean;
  memberships: MembershipInfo[];
  companyId: string | null;
  companyName: string | null;
  role: Role | null;
  actorName: string;
  employer: string | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthInfo;
  }
}

export interface GuardOptions {
  /** Minimum company role. `true` = any active member. Omit for user-level routes (no company needed). */
  company?: Role | true;
  platform?: boolean;
}

export class Authenticator {
  private userCache = new Map<string, string>();
  constructor(
    private db: Db,
    private verify: TokenVerifier,
  ) {}

  private async resolve(req: FastifyRequest, bearer: string): Promise<AuthInfo> {
    let claims: TokenClaims;
    try {
      claims = await this.verify(bearer);
    } catch {
      throw new AppError(401, 'unauthorized', 'Invalid or expired token');
    }
    let userId = this.userCache.get(claims.sub);
    if (!userId) {
      const r = await sql<{ id: string }>`select app_ensure_user(${claims.sub}, ${claims.email ?? null}, ${claims.name ?? null}) as id`.execute(this.db);
      userId = r.rows[0]!.id;
      this.userCache.set(claims.sub, userId);
    }
    const uid = userId;
    return withContext(this.db, { userId: uid, companyId: null, role: null }, async (trx) => {
      const u = (await sql<{ email: string | null; display_name: string | null; is_platform_admin: boolean }>`
        select email, display_name, is_platform_admin from users where id = ${uid}`.execute(trx)).rows[0]!;
      const ms = (await sql<{ id: string; company_id: string; company_name: string; role: Role; status: MembershipStatus; full_name: string; employer: string | null }>`
        select m.id, m.company_id, t.name as company_name, m.role, m.status, m.full_name, m.employer
        from memberships m join app_company_names() t on t.id = m.company_id
        where m.user_id = ${uid} order by m.requested_at`.execute(trx)).rows;
      const memberships: MembershipInfo[] = ms.map((m) => ({ id: m.id, companyId: m.company_id, companyName: m.company_name, role: m.role, status: m.status, fullName: m.full_name, employer: m.employer }));
      const active = memberships.filter((m) => m.status === 'active');
      const wanted = req.headers['x-company-id'];
      let chosen: MembershipInfo | undefined;
      if (typeof wanted === 'string' && wanted) {
        chosen = active.find((m) => m.companyId === wanted);
        if (!chosen && !u.is_platform_admin) throw new AppError(403, 'company_forbidden', 'You are not an active member of that company');
      } else if (active.length === 1) chosen = active[0];
      return {
        userId: uid,
        email: u.email,
        displayName: u.display_name,
        isPlatformAdmin: u.is_platform_admin,
        memberships,
        companyId: chosen?.companyId ?? null,
        companyName: chosen?.companyName ?? null,
        role: chosen?.role ?? null,
        actorName: chosen?.fullName ?? u.display_name ?? u.email ?? 'unknown',
        employer: chosen?.employer ?? null,
      };
    });
  }

  guard(opts: GuardOptions = {}): onRequestAsyncHookHandler {
    return async (req) => this.check(req, opts);
  }

  async check(req: FastifyRequest, opts: GuardOptions = {}): Promise<void> {
    {
      const h = req.headers.authorization;
      if (!h?.startsWith('Bearer ')) throw new AppError(401, 'unauthorized', 'Missing bearer token');
      req.auth = await this.resolve(req, h.slice(7));
      if (opts.platform) {
        if (!req.auth.isPlatformAdmin) throw forbidden('Platform admin only');
        return;
      }
      if (opts.company !== undefined) {
        const a = req.auth;
        if (!a.companyId || !a.role) {
          const active = a.memberships.filter((m) => m.status === 'active');
          if (active.length > 1) throw new AppError(400, 'company_required', 'Send the X-Company-Id header to choose a company');
          throw new AppError(403, 'no_active_membership', 'You are not an active member of any company');
        }
        if (opts.company !== true && !atLeast(a.role, opts.company)) throw forbidden();
      }
    }
  }
}

export const dbContext = (a: AuthInfo): DbContext => ({ userId: a.userId, companyId: a.companyId, role: a.role });
export const platformContext = (a: AuthInfo): DbContext => ({ userId: a.userId, companyId: null, role: null, platform: true });
export const actorOf = (a: AuthInfo, companyId: string | null = a.companyId): Actor => ({ userId: a.userId, name: a.actorName, role: a.isPlatformAdmin && !a.role ? 'platform_admin' : a.role, companyId });

export { needsTwoStep };
