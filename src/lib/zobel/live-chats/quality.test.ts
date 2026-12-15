import { expect, test } from 'vitest';
import { FrameBudget } from './quality.svelte.js';

function windowOfFrames(budget: FrameBudget, late: number) {
  for (let i = 0; i < 24; i++) budget.sample(i < late ? 34 : 16);
  return budget.level;
}

test('sustained slow frames lower quality, isolated stalls and invalid samples do not', () => {
  const budget = new FrameBudget(3);
  for (let i = 0; i < 40; i++) budget.sample(Number.NaN);
  expect(windowOfFrames(budget, 1)).toBe(3);
  expect(windowOfFrames(budget, 5)).toBe(2);
  expect(windowOfFrames(budget, 24)).toBe(1);
  expect(windowOfFrames(budget, 24)).toBe(1);
});

test('automatic quality needs six consecutive smooth windows for each recovery step', () => {
  const budget = new FrameBudget(1);
  for (let i = 0; i < 5; i++) expect(windowOfFrames(budget, 0)).toBe(1);
  expect(windowOfFrames(budget, 3)).toBe(1);
  for (let i = 0; i < 5; i++) expect(windowOfFrames(budget, 0)).toBe(1);
  expect(windowOfFrames(budget, 0)).toBe(2);
  for (let i = 0; i < 6; i++) windowOfFrames(budget, 0);
  expect(budget.level).toBe(3);
});
