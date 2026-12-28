import { render } from '@testing-library/react';
import { useRef } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useChatScroll } from '../src/index';

// jsdom has no layout, so every message is 100 high here, in a box that shows 500.
const ROW = 100;
const SHOWN = 500;
beforeEach(() => {
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) { return this.querySelectorAll('li').length * ROW; });
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(SHOWN);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return { top: [...this.parentElement!.children].indexOf(this) * ROW - this.closest('div[data-box]')!.scrollTop } as DOMRect;
  });
});

const from = (first: number, last: number, by = 'other') => Array.from({ length: last - first + 1 }, (_, n) => ({ id: `m${first + n}`, authorUserId: first + n === last ? by : 'other' }));
function Chat({ messages }: { messages: ReturnType<typeof from> }) {
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  useChatScroll(list, messages, 'me', box);
  return <div data-box ref={box}><ol ref={list}>{messages.map((m) => <li key={m.id}>{m.id}</li>)}</ol></div>;
}
const open = () => {
  const r = render(<Chat messages={from(101, 200)} />);
  const box = r.container.querySelector<HTMLElement>('div[data-box]')!;
  // What stands at the top edge of the box, and how far it is cut off.
  const atTop = () => `${box.querySelectorAll('li')[Math.floor(box.scrollTop / ROW)]?.textContent} -${box.scrollTop % ROW}`;
  return { box, atTop, now: (m: ReturnType<typeof from>) => r.rerender(<Chat messages={m} />) };
};

it('opens at the newest message', () => {
  expect(open().box.scrollTop).toBe(100 * ROW);
});

it('follows new messages at the end, also when the oldest one leaves and the number stays the same', () => {
  const { box, now } = open();
  box.scrollTop = 95 * ROW; // the end, as a browser sets it
  now(from(102, 201));
  expect(box.scrollTop).toBe(100 * ROW);
});

it('keeps the same words in place when earlier messages come in above', () => {
  const { box, atTop, now } = open();
  box.scrollTop = 30;
  expect(atTop()).toBe('m101 -30');
  now(from(1, 200));
  expect(atTop()).toBe('m101 -30');
});

it('does not pull away somebody who reads further back, but shows them what they write', () => {
  const { box, atTop, now } = open();
  box.scrollTop = 4030;
  expect(atTop()).toBe('m141 -30');
  now(from(102, 201));
  expect(atTop()).toBe('m141 -30');
  now(from(103, 202, 'me'));
  expect(box.scrollTop).toBe(100 * ROW);
});
