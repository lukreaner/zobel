import ChatCircleIcon from 'phosphor-svelte/lib/ChatCircleIcon';
import ChatsCircleIcon from 'phosphor-svelte/lib/ChatsCircleIcon';
import FileIcon from 'phosphor-svelte/lib/FileIcon';
import DropHalfIcon from 'phosphor-svelte/lib/DropHalfIcon';
import HandTapIcon from 'phosphor-svelte/lib/HandTapIcon';
import HandSwipeRightIcon from 'phosphor-svelte/lib/HandSwipeRightIcon';
import KeyboardIcon from 'phosphor-svelte/lib/KeyboardIcon';
import ListIcon from 'phosphor-svelte/lib/ListIcon';
import LockSimpleIcon from 'phosphor-svelte/lib/LockSimpleIcon';
import MicrophoneIcon from 'phosphor-svelte/lib/MicrophoneIcon';
import MoonIcon from 'phosphor-svelte/lib/MoonIcon';
import PaintBrushIcon from 'phosphor-svelte/lib/PaintBrushIcon';
import PaletteIcon from 'phosphor-svelte/lib/PaletteIcon';
import SmileyIcon from 'phosphor-svelte/lib/SmileyIcon';
import SubtitlesIcon from 'phosphor-svelte/lib/SubtitlesIcon';
import WaveSineIcon from 'phosphor-svelte/lib/WaveSineIcon';
import { hasDeploymentTheme } from '#lib/deployment/theme.svelte.js';
import { chooseChatLook } from '#lib/zobel/chat-look.svelte.js';
import type { SettingsCategory } from '../registry';

export const appearanceCategory: SettingsCategory = {
  id: 'appearance',
  name: 'settings.appearanceTitle',
  icon: PaintBrushIcon,
  sections: [
    { id: 'look', name: 'zobel.chatLookSection' },
    { id: 'themes', name: 'settings.groups.themes' },
    { id: 'font', name: 'settings.groups.font' },
    { id: 'room-header', name: 'settings.groups.roomHeader' },
  ],
  items: [
    {
      key: 'chatLook',
      section: 'look',
      icon: ChatsCircleIcon,
      name: 'zobel.chatLook',
      description: 'zobel.chatLookHint',
      terms: ['zobel.chatLookTerms'],
      type: 'select',
      options: [
        { value: 'sable', label: 'zobel.chatLookSable' },
        { value: 'messenger', label: 'zobel.chatLookMessenger' },
      ],
      onChange: chooseChatLook,
    },
    {
      key: 'chatLookMenu',
      section: 'look',
      icon: ListIcon,
      name: 'zobel.chatLookMenu',
      description: 'zobel.chatLookMenuHint',
      type: 'select',
      options: [
        { value: 'top', label: 'zobel.chatLookMenuTop' },
        { value: 'bottom', label: 'zobel.chatLookMenuBottom' },
        { value: 'rail', label: 'zobel.chatLookMenuRail' },
      ],
      shownWhen: { key: 'chatLook', value: 'messenger' },
    },
    {
      key: 'glassLook',
      section: 'look',
      icon: DropHalfIcon,
      name: 'zobel.glassLook',
      description: 'zobel.glassLookHint',
      terms: ['zobel.glassLookTerms'],
      type: 'select',
      options: [
        { value: 'off', label: 'zobel.glassLookOff' },
        { value: 'bars', label: 'zobel.glassLookBars' },
        { value: 'all', label: 'zobel.glassLookAll' },
      ],
    },
    {
      key: 'bubbleTails',
      section: 'look',
      icon: ChatCircleIcon,
      name: 'zobel.bubbleTails',
      description: 'zobel.bubbleTailsHint',
      terms: ['zobel.bubbleTailsTerms'],
      type: 'select',
      options: [
        { value: 'off', label: 'zobel.bubbleTailsOff' },
        { value: 'all', label: 'zobel.bubbleTailsAll' },
        { value: 'last', label: 'zobel.bubbleTailsLast' },
      ],
      shownWhen: { key: 'chatLook', value: 'messenger' },
    },
    {
      key: 'voiceBubble',
      section: 'look',
      icon: MicrophoneIcon,
      name: 'zobel.voiceBubble',
      description: 'zobel.voiceBubbleHint',
      terms: ['zobel.voiceBubbleTerms'],
      type: 'boolean',
      shownWhen: { key: 'chatLook', value: 'messenger' },
    },
    {
      key: 'emojiBubble',
      section: 'look',
      icon: SmileyIcon,
      name: 'zobel.emojiBubble',
      description: 'zobel.emojiBubbleHint',
      terms: ['zobel.emojiBubbleTerms'],
      type: 'boolean',
      shownWhen: { key: 'chatLook', value: 'messenger' },
    },
    {
      key: 'fileBubble',
      section: 'look',
      icon: FileIcon,
      name: 'zobel.fileBubble',
      description: 'zobel.fileBubbleHint',
      terms: ['zobel.fileBubbleTerms'],
      type: 'boolean',
      shownWhen: { key: 'chatLook', value: 'messenger' },
    },
    {
      key: 'fileCaptionBubble',
      section: 'look',
      icon: SubtitlesIcon,
      name: 'zobel.fileCaptionBubble',
      description: 'zobel.fileCaptionBubbleHint',
      terms: ['zobel.fileCaptionBubbleTerms'],
      type: 'boolean',
      shownWhen: { key: 'chatLook', value: 'messenger' },
    },
    {
      key: 'zobelMotion',
      section: 'look',
      icon: HandTapIcon,
      name: 'zobel.motion',
      description: 'zobel.motionHint',
      terms: ['zobel.motionTerms'],
      type: 'boolean',
    },
    {
      key: 'keyboardMotion',
      section: 'look',
      icon: KeyboardIcon,
      name: 'zobel.keyboardMotion',
      description: 'zobel.keyboardMotionHint',
      terms: ['zobel.keyboardMotionTerms'],
      type: 'boolean',
      shownWhen: { key: 'zobelMotion', value: true },
    },
    {
      key: 'scrollSwipe',
      section: 'look',
      icon: HandSwipeRightIcon,
      name: 'zobel.scrollSwipe',
      description: 'zobel.scrollSwipeHint',
      terms: ['zobel.scrollSwipeTerms'],
      type: 'boolean',
      experimental: true,
      shownWhen: { key: 'zobelMotion', value: true },
    },
    {
      key: 'messagePhysics',
      section: 'look',
      icon: WaveSineIcon,
      name: 'zobel.messagePhysics',
      description: 'zobel.messagePhysicsHint',
      terms: ['zobel.messagePhysicsTerms'],
      type: 'select',
      options: [
        { value: 'off', label: 'zobel.messagePhysicsOff' },
        { value: 'light', label: 'zobel.messagePhysicsLight' },
        { value: 'medium', label: 'zobel.messagePhysicsMedium' },
        { value: 'strong', label: 'zobel.messagePhysicsStrong' },
      ],
      shownWhen: { key: 'zobelMotion', value: true },
    },
    {
      key: 'theme',
      section: 'themes',
      icon: MoonIcon,
      name: 'settings.theme',
      terms: ['settings.terms.theme'],
      type: 'select',
      options: [
        { value: 'system', label: 'common.system' },
        { value: 'dark', label: 'common.dark' },
        { value: 'light', label: 'common.light' },
      ],
    },
    {
      key: 'deploymentTheme',
      supported: hasDeploymentTheme,
      section: 'themes',
      icon: PaintBrushIcon,
      name: 'settings.deploymentTheme',
      description: 'settings.deploymentThemeHint',
      type: 'boolean',
    },
    {
      key: 'saturation',
      section: 'themes',
      icon: PaletteIcon,
      name: 'settings.saturation',
      terms: ['settings.terms.saturation'],
      type: 'range',
      step: 0.05,
    },
    {
      key: 'showEncryptionStatusIcon',
      section: 'room-header',
      icon: LockSimpleIcon,
      name: 'settings.showEncryptionStatusIcon',
      type: 'boolean',
    },
  ],
};
