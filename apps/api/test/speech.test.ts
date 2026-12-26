import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { SpeechServiceAway, cleanWords, createWhisper } from '../src/services/speech.js';

const seg = (text: string, avg_logprob = -0.2, no_speech_prob = 0.01) => ({ text, avg_logprob, no_speech_prob });
const words = (...segments: ReturnType<typeof seg>[]) => cleanWords({ detected_language: 'english', segments }).words;

describe('words that nobody said', () => {
  it('are dropped when they are all there is', () => {
    for (const t of ['Thank you.', 'Thanks for watching!', 'Thank you so much for watching.', 'you', 'Bye. Bye.', 'Subtitles by the Amara.org community', 'شكراً للمشاهدة', 'اشتركوا في القناة', '[Music]', '(wind blowing)', '♪ ♪', '...']) expect(words(seg(t)), t).toBe('');
    expect(words()).toBe('');
  });
  it('real words stay, also when they sound alike', () => {
    expect(words(seg('The slab is ready.'), seg(' Thank you.'))).toBe('The slab is ready. Thank you.');
    expect(words(seg('Thank you for the ladder, it is back in the container.'))).toContain('ladder');
    expect(words(seg('[hammering] The rail is loose'))).toBe('The rail is loose');
  });
  it('parts that Whisper hardly believes, and one phrase for ever, are dropped', () => {
    expect(words(seg('Pump is on.'), seg('I love you.', -1.1, 0.8), seg('Zzz blah', -1.6))).toBe('Pump is on.');
    expect(words(...Array.from({ length: 9 }, () => seg('Stop the crane.')))).toBe('Stop the crane. Stop the crane.');
    expect(words(seg('the '.repeat(60)))).toBe('');
  });
  it('the language comes back as a short code', () => {
    expect(cleanWords({ detected_language: 'arabic', segments: [seg('الدرابزين مكسور')] })).toEqual({ words: 'الدرابزين مكسور', language: 'ar' });
  });
});

describe('talking to the speech service', () => {
  let server: Server; let url = ''; let answer: [number, string] = [200, ''];
  beforeAll(async () => {
    server = createServer((req, res) => { req.resume().on('end', () => { res.statusCode = answer[0]; res.end(answer[1]); }); });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise((r) => server.close(r)));
  it('reads its answer', async () => {
    answer = [200, JSON.stringify({ detected_language: 'english', segments: [seg('Hello site')] })];
    expect(await createWhisper(url).transcribe(Buffer.from('x'))).toEqual({ words: 'Hello site', language: 'en' });
  });
  it('a sure guess of the language is passed on; an unsure or missing one is not', async () => {
    const asked: string[] = [];
    const say = (probability: number) => createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)).on('end', () => { const helper = b.includes('detect_language'); if (!helper) asked.push(/name="language"\r\n\r\n(\w+)/.exec(b)![1]!); res.end(JSON.stringify({ detected_language: helper ? 'arabic' : 'english', detected_language_probability: probability, segments: helper ? [] : [seg('كلام')] })); }); });
    for (const [p, passed, language] of [[0.99, 'arabic', 'ar'], [0.3, 'auto', 'en']] as const) {
      const s = say(p); await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
      const u = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
      expect((await createWhisper(u, u).transcribe(Buffer.from('x'))).language).toBe(language);
      expect(asked.pop()).toBe(passed);
      await createWhisper(u, 'http://127.0.0.1:1').transcribe(Buffer.from('x'));
      expect(asked.pop()).toBe('auto');
      await new Promise((r) => s.close(r));
    }
  });
  it('knows "not there yet" from "this went wrong"', async () => {
    answer = [503, '{"error":"loading model"}'];
    await expect(createWhisper(url).transcribe(Buffer.from('x'))).rejects.toBeInstanceOf(SpeechServiceAway);
    await expect(createWhisper('http://127.0.0.1:1').transcribe(Buffer.from('x'))).rejects.toBeInstanceOf(SpeechServiceAway);
    answer = [400, '{"error":"failed to read audio"}'];
    await expect(createWhisper(url).transcribe(Buffer.from('x'))).rejects.toThrow('failed to read audio');
  });
});
