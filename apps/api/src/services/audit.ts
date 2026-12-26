import { sql } from 'kysely';
import type { AuditAction } from '@barrow/shared';
import type { Trx } from '../db.js';

export interface Actor {
  userId: string | null;
  name: string | null;
  role: string | null;
  companyId: string | null;
}

export interface AuditInput {
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
  /** Override the chain (platform actions on a company). Defaults to the actor's company. */
  companyId?: string | null;
}

/**
 * Append one row to the change log. The database trigger assigns seq, prev_hash and hash.
 */
export async function audit(trx: Trx, actor: Actor, action: AuditAction, input: AuditInput = {}): Promise<void> {
  const companyId = input.companyId === undefined ? actor.companyId : input.companyId;
  await sql`insert into audit_log (company_id, actor_user_id, actor_name, actor_role, action, target_type, target_id, metadata)
    values (${companyId}, ${actor.userId}, ${actor.name}, ${actor.role}, ${action}, ${input.targetType ?? null},
            ${input.targetId ?? null}, ${JSON.stringify(input.metadata ?? {})}::jsonb)`.execute(trx);
}
