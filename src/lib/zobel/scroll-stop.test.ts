import { describe, expect, it } from 'vitest';

import { notePress, noteScroll, pressCaughtAScroll } from './scroll-stop.js';

describe('a finger put down on a list', () => {
  it('has caught it while it was still gliding', () => {
    noteScroll(1000);
    noteScroll(1016);
    notePress(1030);
    expect(pressCaughtAScroll()).toBe(true);
  });

  it('is a press of its own once the list has come to rest', () => {
    noteScroll(1000);
    notePress(1400);
    expect(pressCaughtAScroll()).toBe(false);
  });

  it('is judged anew each time', () => {
    noteScroll(2000);
    notePress(2010);
    notePress(2600);
    expect(pressCaughtAScroll()).toBe(false);
  });
});
