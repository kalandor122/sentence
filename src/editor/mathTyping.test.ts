// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { MathInline } from "./extensions";
import { MathTyping } from "./mathTyping";

function createEditor(content = "<p></p>"): Editor {
  return new Editor({
    extensions: [StarterKit, MathInline, MathTyping],
    content,
  });
}

// Tiptap triggers input rules from the `handleTextInput` prop, so typing has
// to go through it one character at a time; dispatching insertText directly
// would bypass the rule the way pasting does.
function typeText(editor: Editor, text: string): void {
  for (const char of text) {
    const { view } = editor;
    const { from, to } = view.state.selection;
    const handled = view.someProp("handleTextInput", (handler) =>
      handler(view, from, to, char, () => view.state.tr.insertText(char, from, to)),
    );
    if (!handled) {
      view.dispatch(view.state.tr.insertText(char, from, to));
    }
  }
}

function mathLatexes(editor: Editor): string[] {
  const latexes: string[] = [];
  editor.state.doc.descendants((node) => {
    if (node.type.name === "mathInline") latexes.push(String(node.attrs.latex));
  });
  return latexes;
}

interface Child {
  type: string;
  text: string;
  latex: string;
}

function paragraphChildren(editor: Editor): Child[] {
  const children: Child[] = [];
  editor.state.doc.firstChild?.forEach((node) => {
    children.push({
      type: node.type.name,
      text: node.isText ? node.text ?? "" : "",
      latex: typeof node.attrs.latex === "string" ? node.attrs.latex : "",
    });
  });
  return children;
}

describe("MathTyping", () => {
  it("converts typed $x^2$ into a mathInline node with canonical LaTeX", () => {
    const editor = createEditor();
    typeText(editor, "$x^2$");
    expect(mathLatexes(editor)).toEqual(["x^{2}"]);
    expect(editor.state.doc.firstChild?.childCount).toBe(1);
    expect(editor.getText()).toBe("");
    editor.destroy();
  });

  it("converts Desmos notation in the $...$ delimiters", () => {
    const cases: Array<[string, string]> = [
      ["$x$", "x"],
      ["$sqrt(2)$", "\\sqrt{2}"],
      ["$a/b$", "\\frac{a}{b}"],
      ["$\\alpha$", "\\alpha"],
    ];
    for (const [typed, latex] of cases) {
      const editor = createEditor();
      typeText(editor, typed);
      expect(mathLatexes(editor)).toEqual([latex]);
      editor.destroy();
    }
  });

  it("replaces only the typed formula and keeps the surrounding prose", () => {
    const editor = createEditor();
    typeText(editor, "see $a/b$ here");
    expect(paragraphChildren(editor)).toEqual([
      { type: "text", text: "see ", latex: "" },
      { type: "mathInline", text: "", latex: "\\frac{a}{b}" },
      { type: "text", text: " here", latex: "" },
    ]);
    editor.destroy();
  });

  it("works inside a heading without disturbing the heading rule", () => {
    const editor = createEditor();
    typeText(editor, "# $x^2$");
    expect(editor.state.doc.firstChild?.type.name).toBe("heading");
    expect(mathLatexes(editor)).toEqual(["x^{2}"]);
    editor.destroy();
  });

  it("leaves dollar amounts in prose untouched", () => {
    const editor = createEditor();
    typeText(editor, "$5 and $10");
    expect(mathLatexes(editor)).toEqual([]);
    expect(editor.getText()).toBe("$5 and $10");
    editor.destroy();
  });

  it("leaves unknown words untouched", () => {
    const editor = createEditor();
    typeText(editor, "$hello$");
    expect(mathLatexes(editor)).toEqual([]);
    expect(editor.getText()).toBe("$hello$");
    editor.destroy();
  });

  it("rejects spaced, dangling and invalid formulas", () => {
    for (const typed of ["$x +$", "$ x$", "$x $", "$\\notacommand$"]) {
      const editor = createEditor();
      typeText(editor, typed);
      expect(mathLatexes(editor)).toEqual([]);
      expect(editor.getText()).toBe(typed);
      editor.destroy();
    }
  });

  it("does not convert across an escaped dollar", () => {
    const editor = createEditor();
    typeText(editor, "\\$5$");
    expect(mathLatexes(editor)).toEqual([]);
    expect(editor.getText()).toBe("\\$5$");
    editor.destroy();
  });

  it("does not treat an escaped closing dollar as a delimiter", () => {
    const editor = createEditor();
    typeText(editor, "$x\\$");
    expect(mathLatexes(editor)).toEqual([]);
    expect(editor.getText()).toBe("$x\\$");
    editor.destroy();
  });

  it("ignores an escaped dollar before the closing delimiter", () => {
    const editor = createEditor();
    typeText(editor, "$a\\$b$");
    expect(mathLatexes(editor)).toEqual([]);
    expect(editor.getText()).toBe("$a\\$b$");
    editor.destroy();
  });

  it("undoes a conversion back to the typed text in one step", () => {
    const editor = createEditor();
    typeText(editor, "$x^2$");
    expect(mathLatexes(editor)).toEqual(["x^{2}"]);

    editor.commands.undo();
    expect(mathLatexes(editor)).toEqual([]);
    expect(editor.getText()).toBe("$x^2$");

    editor.commands.redo();
    expect(mathLatexes(editor)).toEqual(["x^{2}"]);
    editor.destroy();
  });
});
