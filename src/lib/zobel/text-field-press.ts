const TEXT_FIELDS = 'input, textarea, [contenteditable]:not([contenteditable="false"])';

/**
 * Whether a press or a context menu happened inside a field one types in, such as the message
 * field of a message being edited. A touch there selects text: Android's WebView reports a
 * double tap that selects a word as a context menu, which must not open the message's menu.
 */
export function inTextField(event: Event): boolean {
  return event.target instanceof Element && event.target.closest(TEXT_FIELDS) !== null;
}
