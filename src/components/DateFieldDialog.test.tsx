import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { formatDateField } from "../lib/dateField";
import DateFieldDialog from "./DateFieldDialog";

function render(initialFormat = "", editing = false) {
  return renderToStaticMarkup(
    <DateFieldDialog
      open
      initialFormat={initialFormat}
      editing={editing}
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

describe("DateFieldDialog", () => {
  it("offers the default \\today format with a live preview", () => {
    const html = render();
    expect(html).toContain("Date and time");
    expect(html).toContain("Default (\\today)");
    expect(html).toContain(formatDateField(""));
    expect(primaryButton(html)).not.toContain("disabled");
  });

  it("previews a chosen format in the current date", () => {
    const html = render("yyyy-MM-dd", true);
    expect(html).toContain("Edit date and time");
    expect(html).toContain(formatDateField("yyyy-MM-dd"));
    expect(primaryButton(html)).not.toContain("disabled");
  });

  it("keeps a custom format string editable and rejects an unknown token", () => {
    const invalid = render("not-a-format");
    expect(invalid).toContain('aria-label="Custom date format"');
    expect(invalid).toContain('aria-invalid="true"');
    expect(invalid).toContain("Invalid format");
    expect(primaryButton(invalid)).toContain("disabled");
  });
});
