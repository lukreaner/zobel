import { afterEach, beforeEach, expect, onTestFinished, test } from 'vitest';
import { commands } from 'vitest/browser';

import { render } from 'vitest-browser-svelte';
import VoiceMessagePlayer from '#lib/ui/VoiceMessagePlayer.svelte';
import { preferences } from '#lib/settings/preferences.svelte.js';
import { joinBubbles, messageChanged } from './live-chats/bubbles.js';
import { watchGlass } from './live-chats/glass.js';
import { imageGlow } from './live-chats/media.js';
import { liveQuality } from './live-chats/quality.svelte.js';

declare module 'vitest/browser' {
  interface BrowserCommands {
    emulateReducedMotion: (motion: 'reduce' | 'no-preference') => Promise<void>;
  }
}

const original = {
  reducedMotion: preferences.reducedMotion,
  zobelMotion: preferences.zobelMotion,
  liveChatQuality: preferences.liveChatQuality,
  blurMedia: preferences.blurMedia,
  glassTilt: preferences.glassTilt,
  glassLook: preferences.glassLook,
  reactionWave: preferences.reactionWave,
  voiceKeepsPlaying: preferences.voiceKeepsPlaying,
};

beforeEach(async () => {
  await commands.emulateReducedMotion('no-preference');
  preferences.reducedMotion = false;
  preferences.zobelMotion = true;
  preferences.liveChatQuality = 'standard';
});

afterEach(async () => {
  Object.assign(preferences, original);
  await commands.emulateReducedMotion('reduce');
});

function feed() {
  const view = document.createElement('div');
  view.setAttribute('role', 'feed');
  view.style.cssText = 'position:fixed;top:0;width:320px;height:200px;overflow:auto';
  document.body.append(view);
  onTestFinished(() => {
    view.remove();
  });
  return view;
}

test('reduced motion, motion master switch and quality override individual effects', async () => {
  expect(liveQuality()).toBe(2);
  preferences.liveChatQuality = 'high';
  expect(liveQuality()).toBe(3);
  preferences.liveChatQuality = 'eco';
  expect(liveQuality()).toBe(1);
  preferences.liveChatQuality = 'off';
  expect(liveQuality()).toBe(0);
  preferences.liveChatQuality = 'auto';
  preferences.zobelMotion = false;
  expect(liveQuality()).toBe(0);
  preferences.zobelMotion = true;
  preferences.reducedMotion = true;
  expect(liveQuality()).toBe(0);
  preferences.reducedMotion = false;
  await commands.emulateReducedMotion('reduce');
  await expect.poll(liveQuality).toBe(0);
});

test('only adjacent grouped messages join, without changing feed geometry', async () => {
  const view = feed();
  const first = document.createElement('div');
  first.innerHTML =
    '<article class="message layout-bubble"><div class="message-main" style="position:relative"><div class="content-bubble" style="height:44px;background:blue">Hi!</div></div></article>';
  const last = document.createElement('div');
  last.innerHTML = first.innerHTML;
  view.append(first, last);
  const height = view.scrollHeight;
  expect(joinBubbles(first, last)).toBe(false);
  last.className = 'collapsed';
  expect(joinBubbles(first, last)).toBe(true);
  expect(view.scrollHeight).toBe(height);
  const effect = () => view.querySelector('[data-zobel-effect]');
  expect(effect()).not.toBeNull();
  await expect.poll(effect).toBeNull();
  last.style.marginTop = '300px';
  messageChanged(last, false);
  expect(effect()).toBeNull();
  preferences.reactionWave = false;
  messageChanged(first, false);
  expect(effect()).toBeNull();
});

test('glow samples loaded pixels only while visible and skips blurred media', async () => {
  const view = feed();
  const frame = document.createElement('div');
  frame.className = 'image';
  const image = new Image(40, 40);
  image.className = 'media-image-content';
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas unavailable');
  context.fillStyle = '#ff0000';
  context.fillRect(0, 0, canvas.width, canvas.height);
  image.src = canvas.toDataURL();
  await image.decode();
  frame.append(image);
  view.append(frame);
  preferences.blurMedia = true;
  expect(imageGlow(frame)).toBeUndefined();
  preferences.blurMedia = false;
  const stop = imageGlow(frame);
  onTestFinished(() => stop?.());
  const glow = () => frame.style.getPropertyValue('--zobel-glow');
  await expect.poll(glow).toContain('255 0 0');
  frame.style.marginTop = '500px';
  await expect.poll(glow).toBe('');
});

test('glass reflections require explicit opt-in and clean up on disconnect', async () => {
  const view = feed();
  view.className = 'composer';
  preferences.glassLook = 'bars';
  preferences.glassTilt = false;
  expect(watchGlass()).toBeUndefined();
  preferences.glassTilt = true;
  const stop = watchGlass();
  onTestFinished(() => stop?.());
  window.dispatchEvent(
    new PointerEvent('pointermove', { pointerType: 'mouse', clientX: 10, clientY: 20 })
  );
  const reflection = () => view.style.getPropertyValue('--zobel-reflection');
  await expect.poll(reflection).toContain('radial-gradient');
  stop?.();
  expect(reflection()).toBe('');
});

test('voice pulse follows the stored waveform, then stops on pause', async () => {
  preferences.voiceKeepsPlaying = false;
  const { container } = await render(VoiceMessagePlayer, {
    url: 'data:audio/wav;base64,',
    body: 'Voice',
    durationMs: 4000,
    waveform: [1, 4, 0, 2],
  });
  const player = container.querySelector<HTMLElement>('.voice-message-player');
  const audio = container.querySelector('audio');
  if (!audio || !player) throw new Error('Missing audio controls');
  const pulse = () => player.style.getPropertyValue('--pulse');
  expect(pulse()).toBe('');
  audio.dispatchEvent(new Event('play'));
  await expect.poll(pulse).toBe('0.125');
  Object.defineProperty(audio, 'currentTime', { value: 1.5 });
  audio.dispatchEvent(new Event('timeupdate'));
  await expect.poll(pulse).toBe('0.5');
  audio.dispatchEvent(new Event('pause'));
  await expect.poll(pulse).toBe('');
});
