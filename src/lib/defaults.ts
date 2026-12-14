import type {
  GitState,
  ProjectSettings,
  SentenceDocument,
} from "./types";

// geometry's own defaults for headsep and footskip. A project that leaves the
// distances unset (or at these values) writes the geometry line it always had.
export const DEFAULT_HEADER_DISTANCE = 25;
export const DEFAULT_FOOTER_DISTANCE = 30;

export const DEFAULT_SETTINGS: ProjectSettings = {
  title: "Untitled document",
  author: "",
  affiliation: "",
  email: "",
  subtitle: "",
  date: "",
  abstract: "",
  keywords: "",
  primaryCategory: "",
  crossListCategories: "",
  arxivComment: "",
  documentClass: "article",
  paperSize: "a4paper",
  fontSize: "11pt",
  margins: "normal",
  fontFamily: "default",
  lineSpacing: "single",
  language: "english",
  hyphenation: "auto",
  justification: "justify",
  paragraphSpacing: "indent",
  paragraphSpaceBefore: 0,
  paragraphSpaceAfter: 10,
  columns: "one",
  columnRule: false,
  columnRuleWidth: 0.5,
  columnGap: 10,
  figureCaptionPosition: "bottom",
  tableCaptionPosition: "top",
  figureNumberFormat: "arabic",
  figureNumberStart: 1,
  tableNumberFormat: "arabic",
  tableNumberStart: 1,
  citationStyle: "numeric",
  includeToc: false,
  tocTitle: "",
  pageNumberFormat: "arabic",
  footnoteNumberFormat: "arabic",
  footnoteNumberRestart: "continuous",
  pageNumberStart: 1,
  pageNumberXOfY: false,
  header: "",
  footer: "",
  differentFirstPage: false,
  mirrorMargins: false,
  lineNumbers: false,
  lineNumberRestart: "continuous",
  watermark: "",
  watermarkScale: 1,
  watermarkColor: "gray",
  spellcheck: true,
  preamble: "",
};

export const EMPTY_GIT_STATE: GitState = {
  isRepository: false,
  status: {
    branch: "main",
    detached: false,
    ahead: 0,
    behind: 0,
    changes: [],
    remoteUrl: null,
  },
  history: [],
  branches: [],
};

export function createWelcomeDocument(title = "Untitled document"): SentenceDocument {
  void title;
  return {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 1 },
        content: [{ type: "text", text: "Introduction" }],
      },
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "Start with the problem, the gap, and the contribution. The title, authors, and abstract live in Paper properties.",
          },
        ],
      },
    ],
  };
}

export const DEMO_DOCUMENT: SentenceDocument = {
  type: "doc",
  content: [
    {
      type: "heading",
      attrs: { level: 1 },
        content: [{ type: "text", text: "Introduction" }],
    },
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "A sentence is not merely ",
        },
        {
          type: "text",
          marks: [{ type: "italic" }],
          text: "a container for information",
        },
        {
          type: "text",
          text: ". It is a small structure of attention, carrying an idea from one mind into another.",
        },
      ],
    },
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "Drafting with constraints" }],
    },
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          marks: [{ type: "comment", attrs: { markId: "demo-comment" } }],
          text: "Good tools stay close to the work. They make the structure visible without turning every decision into ceremony. A paragraph should feel like a paragraph, a table like a table, and the source should remain legible to both people and machines.",
        },
      ],
    },
    {
      type: "blockquote",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Clarity arrives when the mechanics disappear and only the thought remains.",
            },
          ],
        },
      ],
    },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "The central model can be expressed compactly: " },
        {
          type: "text",
          marks: [{ type: "code" }],
          text: "meaning = structure + language",
        },
        { type: "text", text: "." },
      ],
    },
  ],
};
