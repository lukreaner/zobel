/** Where the parts of `ZobelMessageFocus.svelte` go on the screen. Kept apart so it can be tested. */

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface FocusInput {
  /** The message where the chat has it. */
  message: Box;
  /** One's own message, which sits at the far side of the line. */
  own: boolean;
  rtl: boolean;
  viewport: { width: number; height: number };
  safeTop: number;
  safeBottom: number;
  /** The menu and the strip of reactions as they would be with all the room they like. */
  menu: { width: number; height: number };
  strip: { width: number; height: number };
  /** Where the finger (or the pointer) pressed, if it pressed on the message. */
  press?: { x: number; y: number } | null;
}

export interface FocusPlace {
  /** The parts hang on the message's right edge. */
  right: boolean;
  /** How far the message moves to make room, down being positive. */
  shift: number;
  /** The message where the chat has it; the hole moves by `shift` as the message does. */
  hole: Box;
  strip: { left: number; top: number };
  menu: { left: number; top: number; maxHeight: number };
}

const GAP = 8;
const MARGIN = 12;
/** Room between the reactions and the point pressed, so the finger does not cover them. */
const FINGER = 36;
/** A menu longer than this share of the screen scrolls, so the message keeps its place in sight. */
const MENU_SHARE = 0.55;
const MENU_LEAST = 132;

function between(value: number, least: number, most: number): number {
  return Math.max(least, Math.min(value, most));
}

export function placeFocus(input: FocusInput): FocusPlace {
  const { message, viewport } = input;
  const right = input.own !== input.rtl;
  const top = input.safeTop + MARGIN;
  const bottom = viewport.height - input.safeBottom - MARGIN;
  const menuHeight = Math.min(input.menu.height, Math.max(MENU_LEAST, (bottom - top) * MENU_SHARE));
  const stripRoom = input.strip.height > 0 ? input.strip.height + GAP : 0;
  const highest = top + stripRoom;
  const lowest = bottom - menuHeight - GAP;
  const messageBottom = message.top + message.height;

  let shift = 0;
  if (messageBottom > lowest) shift = lowest - messageBottom;
  if (message.top + shift < highest) {
    // A message that fits comes down below the reactions; one that is too tall keeps its end in
    // sight, above the menu, and loses its beginning.
    shift = message.height <= lowest - highest ? highest - message.top : lowest - messageBottom;
  }

  const edge = (width: number): number =>
    between(
      right ? message.left + message.width - width : message.left,
      MARGIN,
      Math.max(MARGIN, viewport.width - MARGIN - width)
    );

  const menuTop = Math.min(messageBottom + shift + GAP, bottom - menuHeight);

  // The reactions go above the message, or, pressed lower down a tall one, just above the
  // finger, and across from it: where the hand already is.
  let stripTop = Math.max(top, message.top + shift - stripRoom);
  let stripLeft = edge(input.strip.width);
  if (input.press && input.strip.height > 0) {
    const byFinger = Math.min(
      input.press.y + shift - FINGER - input.strip.height,
      menuTop - GAP - input.strip.height
    );
    if (byFinger > stripTop) stripTop = byFinger;
    stripLeft = between(
      input.press.x - input.strip.width / 2,
      MARGIN,
      Math.max(MARGIN, viewport.width - MARGIN - input.strip.width)
    );
  }

  return {
    right,
    shift,
    hole: { left: message.left, top: message.top, width: message.width, height: message.height },
    strip: { left: stripLeft, top: stripTop },
    menu: { left: edge(input.menu.width), top: menuTop, maxHeight: menuHeight },
  };
}
