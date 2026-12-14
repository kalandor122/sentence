import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import MathDialog from "./MathDialog";

function render(
  latex: string,
  display = false,
  options: { numbered?: boolean; label?: string } = {},
) {
  return renderToStaticMarkup(
    <MathDialog
      open
      display={display}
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

describe("MathDialog", () => {
  it("accepts literal text containing the marker used to report render errors", () => {
    for (const html of [render("\\text{katex-error}"), render("\\text{katex-error}", true)]) {
      // The preview renders the formula, as text rather than KaTeX's error span.
      expect(html).toContain('<span class="katex"');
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
