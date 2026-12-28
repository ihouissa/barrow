import * as React from 'react';

/** This close to the end, in pixels, counts as reading the newest message. */
const NEAR = 80;

/**
 * Where a chat stands. It opens at the newest message and follows new ones, but only for a person who is at the end or who wrote it.
 * Somebody who reads further back stays at the same words, also when earlier messages come in above them.
 * `box` is the part that scrolls; without it, the page. Put `[overflow-anchor:none]` on the list, or some browsers move it a second time.
 */
export function useChatScroll(list: React.RefObject<HTMLElement | null>, messages: { id: string; authorUserId: string | null }[], myId: string, box?: React.RefObject<HTMLElement | null>) {
  const before = React.useRef<{ first: string; last: string; row: Element; top: number; height: number } | null>(null);
  React.useLayoutEffect(() => {
    const el = box ? box.current : document.scrollingElement ?? document.documentElement;
    const row = list.current?.lastElementChild;
    const first = messages[0];
    const last = messages.at(-1);
    if (!el || !row || !first || !last) return;
    const top = (r: Element) => r.getBoundingClientRect().top + el.scrollTop;
    const was = before.current;
    const wasAtEnd = was ? was.height - el.scrollTop - el.clientHeight < NEAR : true;
    if (!was || (was.last !== last.id && (wasAtEnd || last.authorUserId === myId))) el.scrollTop = el.scrollHeight;
    else if (was.first !== first.id && was.row.isConnected) el.scrollTop += top(was.row) - was.top;
    before.current = { first: first.id, last: last.id, row, top: top(row), height: el.scrollHeight };
  });
}
