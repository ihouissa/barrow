import type { Config } from '../config.js';

export interface KeycloakAdmin {
  /** Grant or revoke the two_step realm role so Keycloak enforces TOTP for site managers. */
  setTwoStep(keycloakSub: string, enabled: boolean): Promise<void>;
}

export function createKeycloakAdmin(c: Config, warn: (m: string) => void): KeycloakAdmin {
  const base = `${c.KEYCLOAK_URL}/admin/realms/${c.KEYCLOAK_REALM}`;
  async function token(): Promise<string> {
    const r = await fetch(`${c.KEYCLOAK_URL}/realms/${c.KEYCLOAK_REALM}/protocol/openid-connect/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: c.KEYCLOAK_ADMIN_CLIENT_ID, client_secret: c.KEYCLOAK_ADMIN_CLIENT_SECRET }),
    });
    if (!r.ok) throw new Error(`token ${r.status}`);
    return ((await r.json()) as { access_token: string }).access_token;
  }
  return {
    async setTwoStep(sub, enabled) {
      if (!c.KEYCLOAK_ADMIN_SYNC) return;
      try {
        const h = { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' };
        // The service account has manage-users but not view-realm, so GET /roles/two_step is 403. Read the role from the user's own
        // mappings instead: "available" lists it while it is not granted, "realm" lists it while it is.
        const list = await fetch(`${base}/users/${sub}/role-mappings/realm${enabled ? '/available' : ''}`, { headers: h });
        if (!list.ok) throw new Error(`role lookup ${list.status}`);
        const role = ((await list.json()) as { id: string; name: string }[]).find((x) => x.name === 'two_step');
        if (!role) return; // already in the wanted state
        const r = await fetch(`${base}/users/${sub}/role-mappings/realm`, { method: enabled ? 'POST' : 'DELETE', headers: h, body: JSON.stringify([role]) });
        if (!r.ok) warn(`keycloak role sync failed for ${sub}: ${r.status}`);
      } catch (e) {
        warn(`keycloak role sync failed for ${sub}: ${(e as Error).message}`);
      }
    },
  };
}
