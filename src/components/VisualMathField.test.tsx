import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import VisualMathField from "./VisualMathField";

describe("VisualMathField", () => {
  it("renders a math-field without a browser environment", () => {
    const html = renderToStaticMarkup(
      <VisualMathField value="x^2" onChange={() => {}} ariaLabel="Equation" />,
    );
    expect(html).toContain("<math-field");
    expect(html).toContain('class="visual-math-field"');
    expect(html).toContain('class="visual-math-field-field"');
    expect(html).toContain('aria-label="Equation"');
  });

  it("marks display equations", () => {
    const html = renderToStaticMarkup(
      <VisualMathField
        value=""
        onChange={() => {}}
        display
        placeholder="Type or tap a template"
      />,
    );
    expect(html).toContain('class="visual-math-field visual-math-field-display"');
  });
});
