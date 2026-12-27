import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { allowTestSignIn, stopTestSignIn, wantsTestSignIn } from '@barrow/ui';

const answer = (text: string, ok = true) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok, text: async () => text })));
beforeEach(() => sessionStorage.clear());
afterEach(() => vi.unstubAllGlobals());

test('a test copy signs in by itself, one time, and again after a sign-in that worked', async () => {
  answer('on');
  expect(await wantsTestSignIn()).toBe(true);
  expect(await wantsTestSignIn()).toBe(false);
  allowTestSignIn();
  expect(await wantsTestSignIn()).toBe(true);
});
test('signing out keeps the normal sign-in page', async () => {
  answer('on');
  stopTestSignIn();
  expect(await wantsTestSignIn()).toBe(false);
});
test('every other copy asks for a sign-in', async () => {
  for (const [text, ok] of [['', true], ['<!doctype html>', true], ['on', false]] as const) {
    answer(text, ok);
    expect(await wantsTestSignIn()).toBe(false);
  }
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
  expect(await wantsTestSignIn()).toBe(false);
});
