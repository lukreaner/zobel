import { readableOn } from '../designer/design.js';
import type { Style } from './books.svelte.js';

export function accentText(hex: string) {
  return readableOn(hex, '#ffffff', '#000000');
}
export function bubbleRadius(shape: Style['shape']) {
  return { default: undefined, round: '1.55rem', square: '.32rem', leaf: '1.35rem .45rem' }[shape];
}
