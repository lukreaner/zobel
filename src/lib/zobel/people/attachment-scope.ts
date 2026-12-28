import { createContext } from 'svelte';

export interface AttachmentSource {
  id: string;
  network: string;
}

export interface AttachmentScope {
  chats(): AttachmentSource[];
  jump(roomId: string, eventId: string): void;
}

export const [useAttachmentScope, provideAttachmentScope, hasAttachmentScope] =
  createContext<AttachmentScope>();
