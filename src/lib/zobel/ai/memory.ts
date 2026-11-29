export type MemoryFit = 'fits' | 'tight' | 'too-much';

/**
 * Whether a model would fit into the memory that is free now. Android ends apps that grow
 * into the last of it, so more than two thirds of what is free counts as tight.
 */
export function memoryFit(
  ramBytes: number,
  memory: { availableBytes: number } | null
): MemoryFit | null {
  if (!memory || memory.availableBytes <= 0) return null;
  if (ramBytes > memory.availableBytes) return 'too-much';
  if (ramBytes * 3 > memory.availableBytes * 2) return 'tight';
  return 'fits';
}
