import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { GroupMemberView } from '#src/generated/protocol';

const preferences = vi.hoisted(() => ({ chatLook: 'messenger' }));
vi.mock('#lib/settings/preferences.svelte.js', () => ({ preferences }));

const { facesOf, hasFace, soleFace } = await import('./chat-faces.js');

function person(name: string): GroupMemberView {
  return { user_id: `@${name}:example.org`, name, avatar_url: `mxc://example.org/${name}` };
}

function room(
  people: string[],
  rest: { is_direct?: boolean; room_kind?: 'text' | 'voice' | 'space' } = {}
) {
  return {
    group_members: people.map(person),
    is_direct: rest.is_direct ?? false,
    room_kind: rest.room_kind ?? ('text' as const),
  };
}

describe('the faces of a chat without a picture', () => {
  beforeEach(() => {
    preferences.chatLook = 'messenger';
  });

  it('are its people in the messenger look', () => {
    expect(facesOf(room(['paul', 'anna'])).map((face) => face.name)).toEqual(['paul', 'anna']);
    expect(soleFace(room(['paul']))?.avatar_url).toBe('mxc://example.org/paul');
  });

  it('are one face only where one other person is there', () => {
    expect(soleFace(room(['paul', 'anna']))).toBeNull();
    expect(soleFace(room([]))).toBeNull();
    expect(soleFace(null)).toBeNull();
  });

  it('stay Sable’s in its own look: only a direct chat of several shows people', () => {
    preferences.chatLook = 'sable';
    expect(facesOf(room(['paul']))).toEqual([]);
    expect(facesOf(room(['paul', 'anna'], { is_direct: true }))).toHaveLength(2);
    expect(hasFace(room([]))).toBe(false);
  });

  it('give way to a letter where nobody is known, but not for the kinds of room with a symbol', () => {
    expect(hasFace(room([]))).toBe(true);
    expect(hasFace(room([], { room_kind: 'voice' }))).toBe(false);
    expect(hasFace(room([], { room_kind: 'space' }))).toBe(false);
    expect(hasFace(undefined)).toBe(false);
  });
});
