/**
 * Marks the times in a message so that they can be tapped (find-dates.ts). They are drawn with
 * the CSS Custom Highlight API, which leaves the message's own markup alone; a tap is told from
 * its place. Without that API nothing is marked, and the message menu offers its time as well.
 */
import type { Attachment } from 'svelte/attachments';

import { findDates, type FoundDate } from './find-dates.js';

const HIGHLIGHT = 'zobel-date';
/** What has a meaning of its own when tapped, or is not prose. */
const NOT_IN = 'a, button, code, pre, time, [data-mx-spoiler], .mention';
/** A finger is not exact. */
const SLACK = 4;

interface Mark {
  range: Range;
  date: FoundDate;
}

function textOf(root: Node): { text: string; parts: { node: Text; start: number }[] } {
  const parts: { node: Text; start: number }[] = [];
  let text = '';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let block: Element | null = null;
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const parent = node.parentElement;
    if (!parent || parent.closest(NOT_IN)) {
      // Keeps what stands on either side apart.
      text += '\u0000';
      continue;
    }
    const within = parent.closest('p, li, blockquote, h1, h2, h3, h4, h5, h6, td, th, div');
    if (block !== null && within !== block) text += '\n';
    block = within;
    parts.push({ node, start: text.length });
    text += node.data;
  }
  return { text, parts };
}

function marksIn(root: Node, sent: number, now: number): Mark[] {
  const { text, parts } = textOf(root);
  const place = (offset: number, end: boolean): [Text, number] | null => {
    for (const { node, start } of parts) {
      const inside = end
        ? offset > start && offset <= start + node.length
        : offset >= start && offset < start + node.length;
      if (inside) return [node, offset - start];
    }
    return null;
  };
  return findDates(text, sent).flatMap((date) => {
    // What is over by now needs no reminder.
    if (date.at <= now && !(date.allDay && date.at + 86_400_000 > now)) return [];
    const from = place(date.index, false);
    const to = place(date.index + date.length, true);
    if (!from || !to) return [];
    const range = document.createRange();
    range.setStart(...from);
    range.setEnd(...to);
    return [{ range, date }];
  });
}

export function dateMarks(
  sent: number,
  onOpen: (date: FoundDate) => void
): Attachment<HTMLElement> {
  return (node) => {
    if (typeof CSS === 'undefined' || !('highlights' in CSS)) return;
    let marks: Mark[] = [];
    const highlight = CSS.highlights.get(HIGHLIGHT) ?? new Highlight();
    CSS.highlights.set(HIGHLIGHT, highlight);
    const apply = (): void => {
      for (const { range } of marks) highlight.delete(range);
      marks = marksIn(node, sent, Date.now());
      for (const { range } of marks) highlight.add(range);
    };
    const at = (x: number, y: number): FoundDate | null =>
      marks.find(({ range }) =>
        [...range.getClientRects()].some(
          (box) =>
            x >= box.left - SLACK &&
            x <= box.right + SLACK &&
            y >= box.top - SLACK &&
            y <= box.bottom + SLACK
        )
      )?.date ?? null;
    const click = (event: MouseEvent): void => {
      if (marks.length === 0 || event.defaultPrevented || event.button !== 0) return;
      if (event.target instanceof Element && event.target.closest(NOT_IN)) return;
      if (window.getSelection()?.toString()) return;
      const date = at(event.clientX, event.clientY);
      if (!date) return;
      event.preventDefault();
      event.stopPropagation();
      onOpen(date);
    };
    const hover = (event: PointerEvent): void => {
      if (marks.length === 0 || event.pointerType !== 'mouse') return;
      node.style.cursor = at(event.clientX, event.clientY) ? 'pointer' : '';
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(node, { subtree: true, childList: true, characterData: true });
    node.addEventListener('click', click);
    node.addEventListener('pointermove', hover, { passive: true });
    return () => {
      observer.disconnect();
      node.removeEventListener('click', click);
      node.removeEventListener('pointermove', hover);
      for (const { range } of marks) highlight.delete(range);
    };
  };
}
