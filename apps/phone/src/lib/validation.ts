import { joinRequestBody } from '@barrow/shared';

export type JoinForm = { siteId: string; fullName: string; employer: string; trade: string; phone: string };
const MESSAGES: Record<keyof JoinForm, string> = {
  siteId: 'Choose your site.', fullName: 'Write your full name.', employer: 'Write who you work for.', trade: 'Write your trade or job.', phone: 'Write a phone number.',
};
/** The errors for the current values. Called on every render, so an error goes away when its field is right. */
export function validateJoin(form: JoinForm): Partial<Record<keyof JoinForm, string>> {
  const r = joinRequestBody.safeParse(form);
  if (r.success) return {};
  return Object.fromEntries(r.error.issues.map((i) => [i.path[0], MESSAGES[i.path[0] as keyof JoinForm]]));
}
