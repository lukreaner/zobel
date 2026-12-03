/**
 * `{@attach toBody}`: moves an element to the end of `<body>` while it is shown. Something that
 * covers the window with `position: fixed` must not sit inside the phone's sliding drawer, whose
 * `transform` would make it cover only the drawer, wherever that is.
 */
export function toBody(node: HTMLElement): () => void {
  document.body.append(node);
  return () => {
    node.remove();
  };
}
