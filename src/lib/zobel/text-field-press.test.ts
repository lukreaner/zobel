// @vitest-environment happy-dom

import { expect, test } from 'vitest';

import { inTextField } from './text-field-press.js';

function eventOn(selector: string): Event {
  const target = document.querySelector(selector);
  if (!target) throw new Error(`nothing matches ${selector}`);
  const event = new MouseEvent('contextmenu', { bubbles: true });
  Object.defineProperty(event, 'target', { value: target });
  return event;
}

test('a press in a field being typed in is told apart from one on the message', () => {
  document.body.innerHTML = `
    <div class="message">
      <p class="body">Hallo</p>
      <div class="editor"><div contenteditable="true"><span class="word">und</span></div></div>
      <textarea></textarea>
      <div contenteditable="false"><span class="frozen">x</span></div>
    </div>`;
  expect(inTextField(eventOn('.word'))).toBe(true);
  expect(inTextField(eventOn('textarea'))).toBe(true);
  expect(inTextField(eventOn('.body'))).toBe(false);
  expect(inTextField(eventOn('.frozen'))).toBe(false);
});
