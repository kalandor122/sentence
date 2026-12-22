// @vitest-environment jsdom
import { act } from "react";
import type { ForwardedRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VisualMathFieldHandle } from "./VisualMathField";
import MathDialog, { hasVisualMathContent, type MathSubmitOptions } from "./MathDialog";
import { insertAtSelection } from "./mathInputHelpers";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface VisualFieldProps {
  value: string;
  onChange: (latex: string) => void;
  display?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  autoFocus?: boolean;
  onSubmit?: () => void;
}

const visualField = vi.hoisted(() => ({
  inserts: [] as string[],
  focusCount: 0,
  props: null as VisualFieldProps | null,
}));

vi.mock("./VisualMathField", async () => {
  const React = await import("react");
  const MockVisualMathField = React.forwardRef(function MockVisualMathField(
    props: VisualFieldProps,
    ref: ForwardedRef<VisualMathFieldHandle>,
  ) {
    visualField.props = props;
    const handle: VisualMathFieldHandle = {
      insert(template: string) {
        visualField.inserts.push(template);
      },
      focus() {
        visualField.focusCount += 1;
      },
    };
    if (typeof ref === "function") ref(handle);
    else if (ref) ref.current = handle;
    return (
      <div
        className={`visual-math-field${props.display ? " visual-math-field-display" : ""}`}
        data-placeholder={props.placeholder}
        data-value={props.value}
      >
        <math-field className="visual-math-field-field" aria-label={props.ariaLabel} />
      </div>
    );
  });
  return { default: MockVisualMathField };
});

function render(
  latex: string,
  display = false,
  options: { numbered?: boolean; label?: string; environment?: string } = {},
) {
  return renderToStaticMarkup(
    <MathDialog
      open
      display={display}
      environment={options.environment}
      initialLatex={latex}
      initialNumbered={options.numbered}
      initialLabel={options.label}
      onClose={() => {}}
      onSubmit={() => {}}
    />,
  );
}

function primaryButton(html: string): string {
  const button = html.match(/<button class="primary-button"[^>]*>[^<]*<\/button>/);
  if (!button) throw new Error("no primary button in dialog");
  return button[0];
}

function markup(html: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  return host;
}

describe("MathDialog", () => {
  it("accepts literal text containing the marker used to report render errors", () => {
    for (const html of [render("\\text{katex-error}"), render("\\text{katex-error}", true)]) {
      expect(html).not.toContain('class="katex-error"');
      expect(html).not.toContain('aria-invalid="true"');
      expect(html).not.toContain("This LaTeX could not be rendered");
      expect(primaryButton(html)).not.toContain("disabled");
    }
  });

  it("still blocks input that KaTeX cannot render", () => {
    const html = render("\\frac{");
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("This LaTeX could not be rendered");
    expect(primaryButton(html)).toContain("disabled");
  });

  it("offers numbering and a label for a display equation only", () => {
    const unnumbered = render("E = mc^2", true);
    expect(unnumbered).toContain("Number this equation");
    expect(unnumbered).not.toContain("eq:energy");

    const numbered = render("E = mc^2", true, { numbered: true, label: "eq:energy" });
    expect(numbered).toContain("Number this equation");
    expect(numbered).toContain("eq:energy");
    expect(numbered).toMatch(/type="checkbox" checked=""/);
    expect(primaryButton(numbered)).not.toContain("disabled");

    const inline = render("E = mc^2", false);
    expect(inline).not.toContain("Number this equation");
  });
});

describe("MathDialog visual mode", () => {
  it("renders the Visual/LaTeX toggle with aria-pressed and defaults to Visual", () => {
    for (const html of [render(""), render("E = mc^2"), render("\\alpha \\, \\beta")]) {
      const host = markup(html);
      const group = host.querySelector('[role="group"][aria-label="Math input mode"]');
      expect(group).not.toBeNull();
      const visual = [...host.querySelectorAll("button")].find(
        (button) => button.textContent === "Visual",
      );
      const latex = [...host.querySelectorAll("button")].find(
        (button) => button.textContent === "LaTeX",
      );
      expect(visual?.getAttribute("aria-pressed")).toBe("true");
      expect(latex?.getAttribute("aria-pressed")).toBe("false");
      expect(visual?.hasAttribute("disabled")).toBe(false);
      expect(host.querySelector("textarea")).toBeNull();
      const field = host.querySelector("math-field");
      expect(field).not.toBeNull();
      expect(field?.getAttribute("aria-label")).toBe("Visual math");
      expect(host.querySelector(".visual-math-field")?.getAttribute("data-placeholder")).toBe(
        "Type or tap a template",
      );
      expect(host.querySelector(".math-palette")).not.toBeNull();
      expect(host.querySelector(".math-preview")).toBeNull();
      const help = host.querySelector("details.math-visual-help");
      expect(help).not.toBeNull();
      expect(help?.textContent).toContain(
        "Click a box or use the arrow keys / Tab to move between boxes.",
      );
      expect(help?.textContent).toContain(
        "The buttons below insert templates and are the keypad; you can also type / for a fraction, ^ for a power, _ for an index, sqrt for √, pi for π.",
      );
      expect(help?.textContent).not.toMatch(/on-screen keyboard|built-in keyboard/i);
      expect(host.textContent).not.toContain("Desmos");
      expect(host.querySelector('[role="listbox"]')).toBeNull();
    }
  });

  it("forces LaTeX mode and disables Visual for environment blocks", () => {
    const host = markup(render("x^2", true, { environment: "align" }));
    const visual = [...host.querySelectorAll("button")].find(
      (button) => button.textContent === "Visual",
    );
    const latex = [...host.querySelectorAll("button")].find(
      (button) => button.textContent === "LaTeX",
    );
    expect(visual?.getAttribute("aria-pressed")).toBe("false");
    expect(visual?.hasAttribute("disabled")).toBe(true);
    expect(visual?.getAttribute("title")).toBe("Environment blocks use LaTeX source");
    expect(latex?.getAttribute("aria-pressed")).toBe("true");
    expect(latex?.hasAttribute("disabled")).toBe(false);
    expect(host.querySelector("textarea")?.getAttribute("aria-label")).toBe("LaTeX source");
    expect(host.querySelector("textarea")?.getAttribute("placeholder")).toBe(
      "\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}",
    );
    expect(host.querySelector("math-field")).toBeNull();
    expect(host.querySelector("details.math-visual-help")).toBeNull();
  });
});

describe("hasVisualMathContent", () => {
  it("treats placeholder-only templates as blank", () => {
    const templates = [
      "",
      "\\frac{\\placeholder{}}{\\placeholder{}}",
      "\\sqrt{\\placeholder{}}",
      "^{\\placeholder{}}",
      "_{\\placeholder{}}",
      "\\sqrt[3]{\\placeholder{}}",
      "\\sqrt[\\placeholder{}]{\\placeholder{}}",
      "\\left|\\placeholder{}\\right|",
      "\\sin(\\placeholder{})",
      "\\log_{\\placeholder{}}(\\placeholder{})",
      "\\sum_{\\placeholder{}}^{\\placeholder{}}\\placeholder{}",
      "\\prod_{\\placeholder{}}^{\\placeholder{}}\\placeholder{}",
      "\\int_{\\placeholder{}}^{\\placeholder{}}\\placeholder{}",
      "\\lim_{\\placeholder{}}\\placeholder{}",
      "{}",
      "+",
    ];
    for (const latex of templates) {
      expect(hasVisualMathContent(latex), latex).toBe(false);
    }
  });

  it("accepts real content including symbols, marks and filled boxes", () => {
    const content = [
      "x",
      "2+2",
      "\\frac{1}{\\placeholder{}}",
      "\\frac{\\placeholder{}}{2}",
      "\\sqrt{x}",
      "x^{2}",
      "\\sqrt[3]{8}",
      "\\sqrt[n]{x}",
      "\\left|x\\right|",
      "\\sin(x)",
      "\\sum_{i=1}^{n}x_i",
      "\\pi",
      "\\alpha + \\beta",
      "\\text{katex-error}",
    ];
    for (const latex of content) {
      expect(hasVisualMathContent(latex), latex).toBe(true);
    }
  });
});

describe("mathInputHelpers", () => {
  it("inserts palette text with caretFromEnd", () => {
    expect(insertAtSelection("", 0, 0, "()/()", 4)).toEqual({ text: "()/()", caret: 1 });
    expect(insertAtSelection("x", 1, 1, "^{}", 1)).toEqual({ text: "x^{}", caret: 3 });
    expect(insertAtSelection("abc", 0, 1, "|", 0)).toEqual({ text: "|bc", caret: 1 });
    expect(insertAtSelection("", 0, 0, "\\frac{}{}", 3)).toEqual({
      text: "\\frac{}{}",
      caret: 6,
    });
  });
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  visualField.inserts.length = 0;
  visualField.focusCount = 0;
  visualField.props = null;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function mountDialog(
  options: {
    initialLatex?: string;
    display?: boolean;
    environment?: string;
    initialNumbered?: boolean;
    initialLabel?: string;
    onClose?: () => void;
    onSubmit?: (latex: string, options: MathSubmitOptions) => void;
  } = {},
) {
  await act(async () => {
    root.render(
      <MathDialog
        open
        display={options.display ?? false}
        environment={options.environment ?? ""}
        initialLatex={options.initialLatex ?? ""}
        initialNumbered={options.initialNumbered}
        initialLabel={options.initialLabel}
        onClose={options.onClose ?? (() => {})}
        onSubmit={options.onSubmit ?? (() => {})}
      />,
    );
  });
}

function textarea(): HTMLTextAreaElement {
  const element = container.querySelector<HTMLTextAreaElement>("textarea");
  if (!element) throw new Error("no textarea in dialog");
  return element;
}

function modeButton(label: string): HTMLButtonElement {
  const button = [...container.querySelectorAll<HTMLButtonElement>(".math-mode-switch button")].find(
    (candidate) => candidate.textContent === label,
  );
  if (!button) throw new Error(`no ${label} mode button`);
  return button;
}

function primary(): HTMLButtonElement {
  const button = container.querySelector<HTMLButtonElement>("button.primary-button");
  if (!button) throw new Error("no primary button in dialog");
  return button;
}

async function click(element: HTMLElement | null) {
  if (!element) throw new Error("nothing to click");
  await act(async () => element.click());
}

async function typeInto(input: HTMLTextAreaElement, value: string, caret = value.length) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(input, value);
    input.setSelectionRange(caret, caret);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function changeVisualField(latex: string) {
  await act(async () => {
    visualField.props?.onChange(latex);
  });
}

async function press(input: HTMLElement, key: string, init: KeyboardEventInit = {}) {
  let event!: KeyboardEvent;
  await act(async () => {
    event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
    input.dispatchEvent(event);
  });
  return event;
}

async function flushCaret() {
  await act(async () => {
    await new Promise<void>((resolve) => {
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => resolve());
      } else {
        setTimeout(resolve, 0);
      }
    });
  });
}

describe("MathDialog interactions", () => {
  it("configures the visual field with label, placeholder, display and auto-focus", async () => {
    await mountDialog({ initialLatex: "x^2", display: true });
    expect(visualField.props).toMatchObject({
      value: "x^2",
      display: true,
      placeholder: "Type or tap a template",
      ariaLabel: "Visual math",
      autoFocus: true,
    });
  });

  it("submits the visual field's trimmed LaTeX with numbering and label options", async () => {
    const submitted: Array<{ latex: string; options: MathSubmitOptions }> = [];
    let closed = 0;
    await mountDialog({
      display: true,
      initialNumbered: true,
      initialLabel: "eq:energy",
      onClose: () => {
        closed += 1;
      },
      onSubmit: (latex, options) => submitted.push({ latex, options }),
    });
    await changeVisualField(" E = mc^2 ");
    await click(primary());
    expect(closed).toBe(1);
    expect(submitted).toEqual([
      { latex: "E = mc^2", options: { numbered: true, label: "eq:energy" } },
    ]);
  });

  it("blocks invalid visual LaTeX and ignores editor-only placeholder boxes", async () => {
    await mountDialog();
    expect(primary().disabled).toBe(true);

    await changeVisualField("\\frac{\\placeholder{}}{\\placeholder{}}");
    expect(container.querySelector('[aria-invalid="true"]')).toBeNull();
    expect(container.textContent).not.toContain("This LaTeX could not be rendered");
    expect(primary().disabled).toBe(true);
    expect(visualField.props?.value).toBe("\\frac{\\placeholder{}}{\\placeholder{}}");

    await changeVisualField("\\frac{1}{\\placeholder{}}");
    expect(primary().disabled).toBe(false);

    await changeVisualField("\\frac{");
    expect(container.querySelector('.math-visual[aria-invalid="true"]')).not.toBeNull();
    expect(container.textContent).toContain("This LaTeX could not be rendered");
    expect(primary().disabled).toBe(true);
  });

  it("keeps the LaTeX-mode blank check unchanged", async () => {
    await mountDialog();
    await click(modeButton("LaTeX"));
    expect(primary().disabled).toBe(true);
    await typeInto(textarea(), "\\frac{}{}");
    expect(primary().disabled).toBe(false);
  });

  it("renders literal text containing the marker used to report render errors", async () => {
    for (const displayMode of [false, true]) {
      await mountDialog({ initialLatex: "\\text{katex-error}", display: displayMode });
      await click(modeButton("LaTeX"));
      const preview = container.querySelector(".math-preview");
      expect(preview?.querySelector(".katex")).not.toBeNull();
      expect(preview?.querySelector(".katex-error")).toBeNull();
      expect(container.querySelector('[aria-invalid="true"]')).toBeNull();
      expect(container.textContent).not.toContain("This LaTeX could not be rendered");
      expect(primary().disabled).toBe(false);
    }
  });

  it("shows the field's LaTeX in the textarea when switching to LaTeX mode", async () => {
    await mountDialog({ initialLatex: "E = mc^2" });
    expect(modeButton("Visual").getAttribute("aria-pressed")).toBe("true");
    await click(modeButton("LaTeX"));
    expect(modeButton("LaTeX").getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector("math-field")).toBeNull();
    const input = textarea();
    expect(input.value).toBe("E = mc^2");
    expect(input.getAttribute("aria-label")).toBe("LaTeX source");
    await flushCaret();
    expect(input.selectionStart).toBe(input.value.length);

    await click(modeButton("Visual"));
    expect(modeButton("Visual").getAttribute("aria-pressed")).toBe("true");
    expect(visualField.props?.value).toBe("E = mc^2");
  });

  it("drops placeholder boxes when showing visual source in LaTeX mode", async () => {
    await mountDialog();
    await changeVisualField("\\sqrt{\\placeholder{}}");
    await click(modeButton("LaTeX"));
    expect(textarea().value).toBe("\\sqrt{}");
  });

  it("switches back to Visual with the textarea text when it is valid", async () => {
    await mountDialog({ initialLatex: "\\alpha \\, \\beta" });
    expect(modeButton("Visual").getAttribute("aria-pressed")).toBe("true");
    await click(modeButton("LaTeX"));
    const input = textarea();
    await typeInto(input, "x^2");
    await click(modeButton("Visual"));
    expect(modeButton("Visual").getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector("textarea")).toBeNull();
    expect(visualField.props?.value).toBe("x^2");
    expect(container.querySelector('.math-notice[role="status"]')).toBeNull();
  });

  it("stays in LaTeX mode with a status notice when LaTeX cannot be shown visually", async () => {
    await mountDialog();
    await click(modeButton("LaTeX"));
    await typeInto(textarea(), "\\frac{");
    await click(modeButton("Visual"));
    expect(modeButton("LaTeX").getAttribute("aria-pressed")).toBe("true");
    expect(modeButton("Visual").getAttribute("aria-pressed")).toBe("false");
    expect(textarea().value).toBe("\\frac{");
    const notice = container.querySelector('.math-notice[role="status"]');
    expect(notice?.textContent).toBe(
      "That LaTeX can't be shown visually yet; staying in LaTeX mode.",
    );
    expect(primary().disabled).toBe(true);

    await typeInto(textarea(), "x^2");
    expect(container.querySelector('.math-notice[role="status"]')).toBeNull();
    await click(modeButton("Visual"));
    expect(modeButton("Visual").getAttribute("aria-pressed")).toBe("true");
    expect(visualField.props?.value).toBe("x^2");
  });

  it("submits raw LaTeX byte-identically in LaTeX mode", async () => {
    const submitted: Array<{ latex: string; options: MathSubmitOptions }> = [];
    await mountDialog({
      initialLatex: "\\alpha \\, \\beta",
      onSubmit: (latex, options) => submitted.push({ latex, options }),
    });
    await click(modeButton("LaTeX"));
    expect(textarea().value).toBe("\\alpha \\, \\beta");
    await click(primary());
    expect(submitted).toEqual([
      { latex: "\\alpha \\, \\beta", options: { numbered: false, label: "" } },
    ]);
  });

  it("inserts placeholder templates through the visual field handle", async () => {
    await mountDialog();
    await click(container.querySelector<HTMLButtonElement>('button[aria-label="Insert fraction"]'));
    await click(container.querySelector<HTMLButtonElement>('button[aria-label="Insert square root"]'));
    await click(container.querySelector<HTMLButtonElement>('button[aria-label="Insert summation"]'));
    expect(visualField.inserts).toEqual([
      "\\frac{\\placeholder{}}{\\placeholder{}}",
      "\\sqrt{\\placeholder{}}",
      "\\sum_{\\placeholder{}}^{\\placeholder{}}\\placeholder{}",
    ]);
  });

  it("inserts LaTeX palette strings with their caret offset in LaTeX mode", async () => {
    await mountDialog({ initialLatex: "\\alpha \\, \\beta" });
    await click(modeButton("LaTeX"));
    const input = textarea();
    const before = input.value;
    input.focus();
    input.setSelectionRange(before.length, before.length);
    await click(container.querySelector<HTMLButtonElement>('button[aria-label="Insert square root"]'));
    expect(input.value).toBe(`${before}\\sqrt{}`);
    await flushCaret();
    expect(input.selectionStart).toBe(before.length + 6);
  });

  it("submits with Ctrl/Cmd+Enter from inside the math field", async () => {
    const submitted: Array<{ latex: string; options: MathSubmitOptions }> = [];
    let closed = 0;
    await mountDialog({
      initialLatex: "E = mc^2",
      onClose: () => {
        closed += 1;
      },
      onSubmit: (latex, options) => submitted.push({ latex, options }),
    });
    const field = container.querySelector<HTMLElement>("math-field");
    if (!field) throw new Error("no math-field in dialog");
    const enter = await press(field, "Enter");
    expect(enter.defaultPrevented).toBe(false);
    expect(closed).toBe(0);

    const submitEvent = await press(field, "Enter", { ctrlKey: true });
    expect(submitEvent.defaultPrevented).toBe(true);
    expect(closed).toBe(1);
    expect(submitted).toEqual([
      { latex: "E = mc^2", options: { numbered: false, label: "" } },
    ]);
  });

  it("submits with Cmd+Enter from the LaTeX textarea", async () => {
    const submitted: Array<{ latex: string; options: MathSubmitOptions }> = [];
    let closed = 0;
    await mountDialog({
      initialLatex: "x^2",
      onClose: () => {
        closed += 1;
      },
      onSubmit: (latex, options) => submitted.push({ latex, options }),
    });
    await click(modeButton("LaTeX"));
    const submitEvent = await press(textarea(), "Enter", { metaKey: true });
    expect(submitEvent.defaultPrevented).toBe(true);
    expect(closed).toBe(1);
    expect(submitted).toEqual([
      { latex: "x^2", options: { numbered: false, label: "" } },
    ]);
  });
});
