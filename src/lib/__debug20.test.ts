import { writeFileSync } from "node:fs";
import { it } from "vitest";
import { DEFAULT_SETTINGS } from "./defaults";
import { documentToLatex, latexToDocument } from "./latex";
import type { SentenceDocument } from "./types";

it("debug", () => {
  const document: SentenceDocument = {
    type: "doc",
    content: [
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              {
                type: "tableCell",
                content: [
                  {
                    type: "orderedList",
                    attrs: { numberFormat: "lower-roman" },
                    content: [
                      {
                        type: "listItem",
                        content: [
                          {
                            type: "paragraph",
                            content: [{ type: "text", text: "only" }],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
  const latex = documentToLatex(document, DEFAULT_SETTINGS);
  const parsed = latexToDocument(latex, DEFAULT_SETTINGS).document;
  writeFileSync(
    ".tools/debug20.json",
    JSON.stringify({ latex, parsed }, null, 2),
  );
});
