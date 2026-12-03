// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { ACTIVE_COMMENT_CLASS, paintActiveComment, revealCommentMark } from "./commentReveal";

function rect(top: number, height: number): DOMRect {
  return {
    top,
    bottom: top + height,
    height,
    left: 0,
    right: 0,
    width: 0,
    x: 0,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

function highlight(root: HTMLElement, markId: string, box: DOMRect): HTMLElement {
  const span = document.createElement("span");
  span.className = "comment-highlight";
  span.dataset.commentId = markId;
  span.getBoundingClientRect = () => box;
  root.append(span);
  return span;
}

function scroller(box: DOMRect, scrollTop: number): HTMLElement {
  const element = document.createElement("div");
  element.getBoundingClientRect = () => box;
  element.scrollTop = scrollTop;
  return element;
}

const viewport = rect(149, 600);
const offScreen = rect(22, 17);
const onScreen = rect(300, 17);

describe("paintActiveComment", () => {
  it("marks every fragment of the selected comment and clears the others", () => {
    const root = document.createElement("div");
    const first = highlight(root, "selected", offScreen);
    const second = highlight(root, "selected", onScreen);
    const other = highlight(root, "other", onScreen);

    paintActiveComment(root, "selected");
    expect(first.classList.contains(ACTIVE_COMMENT_CLASS)).toBe(true);
    expect(second.classList.contains(ACTIVE_COMMENT_CLASS)).toBe(true);
    expect(other.classList.contains(ACTIVE_COMMENT_CLASS)).toBe(false);

    paintActiveComment(root, null);
    expect(first.classList.contains(ACTIVE_COMMENT_CLASS)).toBe(false);
    expect(second.classList.contains(ACTIVE_COMMENT_CLASS)).toBe(false);
  });
});

describe("revealCommentMark", () => {
  it("centres an off-screen highlight through the browser's scroll conversion", () => {
    const root = document.createElement("div");
    const mark = highlight(root, "selected", offScreen);
    const calls: Array<boolean | ScrollIntoViewOptions | undefined> = [];
    mark.scrollIntoView = (options) => calls.push(options);
    const scrollerElement = scroller(viewport, 606);

    revealCommentMark(root, scrollerElement, "selected");

    // The sheet may be zoomed or fit to the pane, so the rect delta is not
    // added to scrollTop directly: scrollIntoView converts it at any scale.
    expect(calls).toEqual([{ block: "center", inline: "nearest" }]);
    expect(scrollerElement.scrollTop).toBe(606);
  });

  it("leaves a comment that is already visible alone", () => {
    const root = document.createElement("div");
    const mark = highlight(root, "selected", onScreen);
    const calls: Array<boolean | ScrollIntoViewOptions | undefined> = [];
    mark.scrollIntoView = (options) => calls.push(options);
    const scrollerElement = scroller(viewport, 606);

    revealCommentMark(root, scrollerElement, "selected");

    expect(calls).toEqual([]);
    expect(scrollerElement.scrollTop).toBe(606);
  });

  it("does nothing for a thread with no highlight left in the document", () => {
    const root = document.createElement("div");
    const mark = highlight(root, "other", offScreen);
    const calls: Array<boolean | ScrollIntoViewOptions | undefined> = [];
    mark.scrollIntoView = (options) => calls.push(options);
    const scrollerElement = scroller(viewport, 606);

    revealCommentMark(root, scrollerElement, "selected");

    expect(calls).toEqual([]);
    expect(scrollerElement.scrollTop).toBe(606);
  });
});
