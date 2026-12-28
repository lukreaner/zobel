/**
 * Talking to a bridge's bot for its page: the direct chat with it (made when there is none),
 * commands sent as plain messages, and the bot's replies read from the chat's live timeline.
 *
 * mautrix's bridges take commands without a prefix only in the reader's "management room",
 * the first direct chat with the bot. Elsewhere a command needs the bridge's prefix (such as
 * `!wa`), which `help` names. Opening a bot asks `help` first without a prefix, then with the
 * known bridge's default one, and keeps what worked.
 */
import type { TimelineItemView } from '#src/generated/protocol';
import type { CoreClient } from '#lib/core/client.svelte.js';
import { RoomTimeline } from '#lib/rooms/timeline.svelte.js';

import type { BridgeBot } from './discovery.js';
import { parseHelp, replyText, type Help } from './replies.js';

/** How long a command waits for the bot's first reply. */
export const REPLY_TIMEOUT_MS = 30_000;
/** How long the first `help` waits before it tries again with a prefix. */
const PROBE_TIMEOUT_MS = 8000;
/** How long a new chat waits for the bot to join before it is asked anything. */
const JOIN_TIMEOUT_MS = 20_000;
const POLL_MS = 150;

export type ConversationState = 'idle' | 'opening' | 'ready' | 'silent' | 'failed';

/** The text of a message from the timeline, as `replies.ts` reads it. */
export function itemText(item: TimelineItemView): string {
  const { content } = item;
  if (content.kind === 'message') return replyText(content.html || content.body);
  if (content.kind === 'image' || content.kind === 'file')
    return content.html ? replyText(content.html) : (content.caption ?? content.filename);
  return '';
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class BotConversation {
  state = $state<ConversationState>('idle');
  roomId = $state<string | null>(null);
  /** The prefix commands need in this chat; `null` in the management room. */
  prefix = $state<string | null>(null);
  help = $state.raw<Help | null>(null);
  /** Commands sent and not yet answered. */
  pending = $state(0);
  error = $state<string | null>(null);
  readonly timeline: RoomTimeline;

  constructor(
    private readonly core: CoreClient,
    readonly bot: BridgeBot
  ) {
    this.timeline = new RoomTimeline(core);
    this.roomId = bot.roomId;
  }

  get accountId(): string | undefined {
    return this.core.session?.account_id;
  }

  /** The messages between the reader and the bot, oldest first. */
  get messages(): TimelineItemView[] {
    return this.timeline.items.filter(
      (item) =>
        item.row === 'message' &&
        (item.sender === this.bot.userId || item.is_own) &&
        item.content.kind !== 'redacted'
    );
  }

  async open(): Promise<void> {
    if (this.state === 'opening' || this.state === 'ready') return;
    this.state = 'opening';
    this.error = null;
    try {
      let fresh = false;
      if (this.roomId === null) {
        // Unencrypted: many self-hosted bridges cannot read encrypted messages.
        this.roomId = await this.core.rpc.rooms.createDm({
          user_id: this.bot.userId,
          encrypted: false,
          encrypt_new: false,
        });
        fresh = true;
      }
      await this.timeline.start(this.roomId);
      if (fresh) await this.until(() => this.botSpoke() || this.botJoined(), JOIN_TIMEOUT_MS);
      await this.probe();
    } catch (error) {
      console.warn('[zobel bots] the chat with the bot did not open', error);
      this.error = error instanceof Error ? error.message : String(error);
      this.state = 'failed';
    }
  }

  async close(): Promise<void> {
    await this.timeline.stop();
    this.state = 'idle';
  }

  /** Asks `help`, without a prefix and then with one, and keeps what the bot answered to. */
  private async probe(): Promise<void> {
    const known = this.latestHelp();
    if (known) {
      this.adoptHelp(known, null);
      this.state = 'ready';
      return;
    }
    const plain = await this.send('help', PROBE_TIMEOUT_MS, null);
    const plainHelp = plain ? parseHelp(itemText(plain)) : null;
    if (plain) {
      if (plainHelp) this.adoptHelp(plainHelp, null);
      this.state = 'ready';
      return;
    }
    const prefix = this.bot.bridge?.prefix;
    if (prefix) {
      const prefixed = await this.send('help', PROBE_TIMEOUT_MS, prefix);
      if (prefixed) {
        const help = parseHelp(itemText(prefixed));
        if (help) this.adoptHelp(help, prefix);
        else this.prefix = prefix;
        this.state = 'ready';
        return;
      }
    }
    this.state = 'silent';
  }

  private adoptHelp(help: Help, triedPrefix: string | null): void {
    this.help = help;
    this.prefix = help.managementRoom === false ? (help.prefix ?? triedPrefix) : triedPrefix;
  }

  /** The bot's last answer to `help` in the chat's recent history, if any. */
  private latestHelp(): Help | null {
    for (const item of [...this.messages].reverse()) {
      if (item.sender !== this.bot.userId) continue;
      const help = parseHelp(itemText(item));
      if (help) return help;
    }
    return null;
  }

  private botSpoke(): boolean {
    return this.timeline.items.some((item) => item.sender === this.bot.userId);
  }

  private botJoined(): boolean {
    return this.timeline.items.some(
      (item) =>
        item.content.kind === 'membership' &&
        item.content.user_id === this.bot.userId &&
        (item.content.change === 'joined' || item.content.change === 'invitation_accepted')
    );
  }

  private async until(check: () => boolean, timeoutMs: number): Promise<boolean> {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      if (check()) return true;
      await wait(POLL_MS);
    }
    return check();
  }

  /**
   * Sends a command and resolves with the bot's first reply after it, or `null` when the bot
   * stays silent. The page shows all of the bot's replies in its log anyway.
   */
  run(command: string, timeoutMs = REPLY_TIMEOUT_MS): Promise<TimelineItemView | null> {
    return this.send(command, timeoutMs, this.prefix);
  }

  /** Commands go one after another: a bot's replies say nothing of which command they answer. */
  private queue: Promise<unknown> = Promise.resolve();

  private send(
    command: string,
    timeoutMs: number,
    prefix: string | null
  ): Promise<TimelineItemView | null> {
    this.pending += 1;
    const task = this.queue.then(() => this.exchange(command, timeoutMs, prefix));
    this.queue = task.catch(() => undefined);
    return task.finally(() => {
      this.pending -= 1;
    });
  }

  private async exchange(
    command: string,
    timeoutMs: number,
    prefix: string | null
  ): Promise<TimelineItemView | null> {
    const roomId = this.roomId;
    if (roomId === null) return null;
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- a snapshot, nothing draws from it
    const before = new Set(this.timeline.items.map((item) => item.id));
    await this.core.rpc.messages.sendRawEvent({
      room_id: roomId,
      event_type: 'm.room.message',
      content: { msgtype: 'm.text', body: prefix ? `${prefix} ${command}` : command },
    });
    let reply: TimelineItemView | null = null;
    await this.until(() => {
      reply =
        this.timeline.items.find(
          (item) =>
            !before.has(item.id) && item.sender === this.bot.userId && item.row === 'message'
        ) ?? null;
      return reply !== null;
    }, timeoutMs);
    return reply;
  }

  /**
   * Sends what the reader typed: an answer to the bot's question, say. Outside the management
   * room an answer needs the prefix like a command.
   */
  async say(text: string): Promise<void> {
    const body = text.trim();
    if (this.roomId === null || body === '') return;
    await this.core.rpc.messages.sendRawEvent({
      room_id: this.roomId,
      event_type: 'm.room.message',
      content: { msgtype: 'm.text', body: this.prefix ? `${this.prefix} ${body}` : body },
    });
  }

  /** Whether the bot knows a command, by its `help`; `true` while `help` is unknown. */
  knows(command: string): boolean {
    if (!this.help) return true;
    return this.help.sections.some((section) =>
      section.commands.some((entry) => entry.name === command)
    );
  }
}
