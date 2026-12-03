// The Review panel's selected thread is painted onto the comment highlight
// spans rather than stored in the document, so it never reaches the LaTeX
// export. These helpers own the DOM side of that selection.
export const ACTIVE_COMMENT_CLASS = "comment-highlight-active";

export function paintActiveComment(root: ParentNode, markId: string | null): void {
  for (const span of root.querySelectorAll<HTMLElement>("[data-comment-id]")) {
    span.classList.toggle(ACTIVE_COMMENT_CLASS, span.dataset.commentId === markId);
  }
}

// A comment that runs over a line break or several blocks is drawn as one
// span per fragment, so the first fragment is what the reader is taken to.
function commentHighlight(root: ParentNode, markId: string): HTMLElement | null {
  for (const span of root.querySelectorAll<HTMLElement>("[data-comment-id]")) {
    if (span.dataset.commentId === markId) return span;
  }
  return null;
}

// The sheet is scaled by the editor zoom and by the fit-to-width factor, but a
// rect is in screen pixels while scrollTop is in the scroller's own pixels.
// Letting the browser's scrollIntoView do the conversion keeps the centring
// exact at every zoom step instead of hard-coding the scale here.
export function revealCommentMark(root: ParentNode, scroller: HTMLElement, markId: string): void {
  const mark = commentHighlight(root, markId);
  if (!mark) return;
  const viewport = scroller.getBoundingClientRect();
  const box = mark.getBoundingClientRect();
  // A highlight already on screen must not jump.
  if (box.top >= viewport.top && box.bottom <= viewport.bottom) return;
  mark.scrollIntoView({ block: "center", inline: "nearest" });
}
