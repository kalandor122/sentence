// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TopBar from "./TopBar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

async function mount(onOpenGit = vi.fn()) {
  await act(async () => {
    root.render(
      <TopBar
        projectName="Paper"
        saveState="saved"
        branch="draft/opening"
        dirty={false}
        onSave={vi.fn()}
        onOpenSettings={vi.fn()}
        onOpenGit={onOpenGit}
        onHome={vi.fn()}
      />,
    );
  });
  return onOpenGit;
}

describe("TopBar", () => {
  it("names the branch button by the action and current branch", async () => {
    const onOpenGit = await mount();
    const button = container.querySelector<HTMLButtonElement>(".branch-pill");
    expect(button).not.toBeNull();
    expect(button?.getAttribute("title")).toBe("Open Git");
    expect(button?.getAttribute("aria-label")).toBe("Open Git, branch draft/opening");
    await act(async () => button?.click());
    expect(onOpenGit).toHaveBeenCalledTimes(1);
  });
});
