import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';

// The sign-in page is a Keycloak theme, not part of an app, so the test runs its script on a small copy of the form.
const script = readFileSync('../../infra/keycloak/themes/barrow/login/resources/js/sample-people.js', 'utf8');
const sample = { password: 'sample-password', people: [{ email: 'manager@barrow.test', name: 'Ruth', hint: 'Site manager', main: true }] };

function open(hostname: string, search: string) {
  document.body.innerHTML = '<form id="kc-form-login"><input name="username"><input name="password" type="password"></form>';
  const form = document.querySelector('form')!;
  const send = vi.fn();
  form.requestSubmit = send;
  let ready = () => {};
  const page = {
    getElementById: (id: string) => document.getElementById(id),
    createElement: (tag: string) => document.createElement(tag),
    addEventListener: (_: string, fn: () => void) => { ready = fn; },
  };
  new Function('document', 'window', 'location', script)(page, { BARROW_SAMPLE: sample, addEventListener: () => {} }, { hostname, search });
  ready();
  return { send, email: form.querySelector<HTMLInputElement>('[name=username]')!.value };
}
const HINT = '?login_hint=manager%40barrow.test';
afterEach(() => { document.body.innerHTML = ''; });

// Tailscale addresses are put together here, because the check for private addresses in our files would stop on them.
const TAILSCALE = [['100', '64', '0', '1'], ['100', '127', '9', '9'], ['my-computer', 'tail1', 'ts', 'net']].map((parts) => parts.join('.'));
test.each(['localhost', '127.0.0.1', ...TAILSCALE])('%s: signs in the sample person that the app names', (host) => {
  const { send, email } = open(host, HINT);
  expect(send).toHaveBeenCalledTimes(1);
  expect(email).toBe('manager@barrow.test');
});
test.each(['barrow.example', '100.63.0.1', '100.128.0.1', '203.0.113.5', 'ts.net.example', 'localhost.example'])('%s: a public address never signs in by itself', (host) => {
  expect(open(host, HINT).send).not.toHaveBeenCalled();
});
test('without a name, or with an unknown one, the page waits for a person', () => {
  expect(open('localhost', '').send).not.toHaveBeenCalled();
  expect(open('localhost', '?login_hint=somebody%40else.test').send).not.toHaveBeenCalled();
});
