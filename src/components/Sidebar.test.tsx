// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CommentThread, SentenceDocument } from "../lib/types";
import Sidebar from "./Sidebar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sampleDocument: SentenceDocument = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "Open passage",
          marks: [{ type: "comment", attrs: { markId: "c-open" } }],
        },
        { type: "text", text: " and " },
        {
          type: "text",
          text: "resolved passage",
          marks: [{ type: "comment", attrs: { markId: "c-resolved" } }],
        },
        { type: "text", text: "." },
      ],
    },
  ],
};

const comments: CommentThread[] = [
  {
    id: "t-open",
    markId: "c-open",
    author: "Ada",
    body: "Open thread body.",
    createdAt: "2026-12-15T09:00:00Z",
    resolved: false,
    replies: [
      {
        id: "r-open-1",
        author: "Grace",
        body: "Nested reply body.",
        createdAt: "2026-12-15T09:05:00Z",
      },
    ],
  },
  {
    id: "t-resolved",
    markId: "c-resolved",
    author: "Ada",
    body: "Resolved thread body.",
    createdAt: "2026-12-15T09:10:00Z",
    resolved: true,
    replies: [],
  },
];

function headings(...items: [number, string][]): SentenceDocument {
  return {
    type: "doc",
    content: items.map(([level, text]) => ({
      type: "heading",
      attrs: { level },
      content: [{ type: "text", text }],
    })),
  };
}

function sidebar(
  document: SentenceDocument,
  onHeadingClick: (position: number) => void,
) {
  return (
    <Sidebar
      open
      panel="outline"
      document={document}
      comments={[]}
      revisions={[]}
      history={[]}
      bibliography=""
      activeCommentId={null}
      canInsertCitations
      onPanelChange={() => {}}
      onBibliographyChange={() => {}}
      onInsertCitationKey={() => {}}
      onInsertCitationManually={() => {}}
      onAddBibliographyEntry={() => {}}
      onAddBibliographyEntryForKey={() => {}}
      onEditBibliographyEntry={() => {}}
      onHeadingClick={onHeadingClick}
      onCommentSelected={() => {}}
      onResolveComment={() => {}}
      onDeleteComment={() => {}}
      onAddReply={() => {}}
      onAcceptRevision={() => {}}
      onRejectRevision={() => {}}
      onAcceptAllRevisions={() => {}}
      onRejectAllRevisions={() => {}}
    />
  );
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function mount(comments: CommentThread[]) {
  await act(async () => {
    root.render(
      <SidebarHarness initialComments={comments} />,
    );
  });
}

async function click(element: HTMLElement | null) {
  if (!element) throw new Error("nothing to click");
  await act(async () => element.click());
}

function SidebarHarness({ initialComments }: { initialComments: CommentThread[] }) {
  const [threads, setThreads] = useState(initialComments);
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);
  const noop = () => {};
  return (
    <Sidebar
      open
      panel="comments"
      document={sampleDocument}
      comments={threads}
      revisions={[]}
      history={[]}
      bibliography=""
      activeCommentId={activeCommentId}
      canInsertCitations={false}
      onPanelChange={noop}
      onBibliographyChange={noop}
      onInsertCitationKey={noop}
      onInsertCitationManually={noop}
      onAddBibliographyEntry={noop}
      onAddBibliographyEntryForKey={noop}
      onEditBibliographyEntry={noop}
      onHeadingClick={noop}
      onCommentSelected={setActiveCommentId}
      onResolveComment={(id, resolved) => {
        setThreads((current) =>
          current.map((thread) => (thread.id === id ? { ...thread, resolved } : thread)),
        );
        if (resolved) {
          setActiveCommentId((current) =>
            current === threads.find((thread) => thread.id === id)?.markId ? null : current,
          );
        }
      }}
      onDeleteComment={noop}
      onAddReply={noop}
      onAcceptRevision={noop}
      onRejectRevision={noop}
      onAcceptAllRevisions={noop}
      onRejectAllRevisions={noop}
    />
  );
}

describe("comment threads (PAR-64)", () => {
  it("nests a reply under its thread and labels every icon-only button", async () => {
    await mount(comments);
    const openThread = [...container.querySelectorAll<HTMLElement>(".comment-thread")].find(
      (card) => card.textContent?.includes("Open thread body."),
    );
    expect(openThread).toBeDefined();
    const replies = openThread?.querySelector(".comment-replies");
    expect(replies).not.toBeNull();
    expect(replies?.getAttribute("role")).toBe("group");
    const reply = replies?.querySelector(".comment-reply");
    expect(reply?.textContent).toContain("Nested reply body.");
    expect(openThread?.querySelector('[aria-label="Reply to Ada\'s comment"]')).not.toBeNull();
    expect(openThread?.querySelector('[aria-label="Resolve comment"]')).not.toBeNull();
    expect(openThread?.querySelector('[aria-label="Delete comment"]')).not.toBeNull();
  });

  it("removes a resolved thread from the comment margin and lets it reopen", async () => {
    await mount(comments);
    // The resolved thread is not in the margin until Show resolved is opened.
    expect(container.querySelector(".comment-list")?.textContent).not.toContain(
      "Resolved thread body.",
    );
    expect(container.querySelectorAll(".comment-list .comment-thread")).toHaveLength(1);

    await click(container.querySelector<HTMLButtonElement>('[aria-label="Resolve comment"]'));
    expect(container.querySelectorAll(".comment-list .comment-thread")).toHaveLength(0);
    expect(container.querySelector(".comment-list")?.textContent).not.toContain(
      "Open thread body.",
    );

    const show = [...container.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
      button.textContent?.startsWith("Show resolved"),
    );
    expect(show?.getAttribute("aria-expanded")).toBe("false");
    await click(show ?? null);
    const resolvedCards = container.querySelectorAll<HTMLElement>("#resolved-comments .comment-thread");
    expect(resolvedCards).toHaveLength(2);
    expect(container.querySelector("#resolved-comments")?.textContent).toContain(
      "Open thread body.",
    );

    const reopened = [...resolvedCards].find((card) => card.textContent?.includes("Open thread body."));
    await click(reopened?.querySelector<HTMLButtonElement>('[aria-label="Reopen comment"]') ?? null);
    expect(container.querySelector(".comment-list")?.textContent).toContain("Open thread body.");
    expect(container.querySelectorAll("#resolved-comments .comment-thread")).toHaveLength(1);
  });
});

describe("navigation pane outline", () => {
  it("lists every heading in document order with its level and jumps on click", async () => {
    const onHeadingClick = vi.fn();
    await act(async () => {
      root.render(sidebar(headings([1, "Introduction"], [2, "Method"], [3, "Details"]), onHeadingClick));
    });
    const entries = [...container.querySelectorAll<HTMLButtonElement>(".outline-entry")];
    expect(entries.map((entry) => entry.querySelector("span")?.textContent)).toEqual([
      "Introduction",
      "Method",
      "Details",
    ]);
    expect(entries.map((entry) => entry.querySelector("small")?.textContent)).toEqual([
      "H1",
      "H2",
      "H3",
    ]);
    expect(entries.map((entry) => entry.className)).toEqual([
      "outline-entry level-1",
      "outline-entry level-2",
      "outline-entry level-3",
    ]);
    await act(async () => {
      entries[1].click();
    });
    expect(onHeadingClick).toHaveBeenCalledWith(1);
  });

  it("shows a new heading immediately when the document changes", async () => {
    await act(async () => {
      root.render(sidebar(headings([1, "Introduction"]), () => {}));
    });
    expect(container.querySelectorAll(".outline-entry")).toHaveLength(1);
    await act(async () => {
      root.render(sidebar(headings([1, "Introduction"], [1, "Summary"]), () => {}));
    });
    const entries = [...container.querySelectorAll(".outline-entry")];
    expect(entries.map((entry) => entry.querySelector("span")?.textContent)).toEqual([
      "Introduction",
      "Summary",
    ]);
    expect(entries[1].querySelector("small")?.textContent).toBe("H1");
  });
});
