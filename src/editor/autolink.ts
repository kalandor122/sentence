import {
  Extension,
  combineTransactionSteps,
  findChildrenInRange,
  getChangedRanges,
  getMarksBetween,
} from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { tokenize } from "linkifyjs";

const UNICODE_WHITESPACE_PATTERN = "[\0- \xA0 ᠎ -  　]";
const UNICODE_WHITESPACE_REGEX = new RegExp(UNICODE_WHITESPACE_PATTERN);
const UNICODE_WHITESPACE_REGEX_END = new RegExp(`${UNICODE_WHITESPACE_PATTERN}$`);

// Tiptap's own autolink rejects any word that tokenizes into more than one
// token unless the extra tokens are a matching pair of parentheses or square
// brackets. Linkify already leaves sentence punctuation outside the link
// (`https://example.org/end.` tokenizes as the URL plus a `.` text token), so
// accept a single link token whose surrounding leftover text is punctuation
// only. That is what typing a URL at the end of a sentence produces.
const LEADING_PUNCTUATION = /^[([{<"'“‘«¿¡]*$/;
const TRAILING_PUNCTUATION = /^[)\]}>.,;:!?…"'”’»]*$/;

type LinkToken = {
  value: string;
  isLink: boolean;
  href: string;
  start: number;
  end: number;
};

type LinkOptions = {
  defaultProtocol?: string;
  protocols?: (string | { scheme: string; optionalSlashes?: boolean })[];
  isAllowedUri?: (
    url: string,
    context: {
      defaultValidate: (url: string) => boolean;
      protocols: (string | { scheme: string; optionalSlashes?: boolean })[];
      defaultProtocol: string;
    },
  ) => boolean;
  shouldAutoLink?: (url: string) => boolean;
};

function hasPunctuationAroundLink(tokens: LinkToken[]): boolean {
  const linkIndexes = tokens.flatMap((token, index) => (token.isLink ? [index] : []));
  if (linkIndexes.length !== 1) return false;
  const linkIndex = linkIndexes[0];
  const leading = tokens.slice(0, linkIndex);
  const trailing = tokens.slice(linkIndex + 1);
  if (leading.length > 1 || trailing.length > 1) return false;
  if (leading.some((token) => !LEADING_PUNCTUATION.test(token.value))) return false;
  if (trailing.some((token) => !TRAILING_PUNCTUATION.test(token.value))) return false;
  return leading.length + trailing.length > 0;
}

// Tiptap's Link extension handles ordinary autolinks (including pasted ones).
// This plugin fills the one gap left by its token-structure check: an address
// directly followed by sentence punctuation. It only adds marks that the Link
// extension has not already added, so normal URLs keep Tiptap's behavior.
export const AutoLink = Extension.create({
  name: "sentenceAutolink",

  addProseMirrorPlugins() {
    const editor = this.editor;

    return [
      new Plugin({
        key: new PluginKey("sentenceAutolink"),
        appendTransaction: (transactions, oldState, newState) => {
          const docChanged =
            transactions.some((transaction) => transaction.docChanged) &&
            !oldState.doc.eq(newState.doc);
          if (!docChanged) return;
          if (transactions.some((transaction) => transaction.getMeta("preventAutolink"))) return;

          const linkType = newState.schema.marks.link;
          if (!linkType) return;
          const linkExtension = editor.extensionManager.extensions.find(
            (extension) => extension.name === "link",
          );
          const options = (linkExtension?.options ?? {}) as LinkOptions;
          const defaultProtocol = options.defaultProtocol ?? "http";
          const protocols = options.protocols ?? [];
          const validate = (url: string) =>
            options.isAllowedUri
              ? options.isAllowedUri(url, {
                  defaultValidate: () => true,
                  protocols,
                  defaultProtocol,
                })
              : true;
          const shouldAutoLink = options.shouldAutoLink ?? (() => true);

          const tr = newState.tr;
          const transform = combineTransactionSteps(oldState.doc, [...transactions]);

          getChangedRanges(transform).forEach(({ newRange }) => {
            const textblocks = findChildrenInRange(
              newState.doc,
              newRange,
              (node) => node.isTextblock,
            );
            let textBlock;
            let textBeforeWhitespace;
            if (textblocks.length > 1) {
              textBlock = textblocks[0];
              textBeforeWhitespace = newState.doc.textBetween(
                textBlock.pos,
                textBlock.pos + textBlock.node.nodeSize,
                undefined,
                " ",
              );
            } else if (textblocks.length) {
              const endText = newState.doc.textBetween(newRange.from, newRange.to, " ", " ");
              if (!UNICODE_WHITESPACE_REGEX_END.test(endText)) return;
              textBlock = textblocks[0];
              textBeforeWhitespace = newState.doc.textBetween(
                textBlock.pos,
                newRange.to,
                undefined,
                " ",
              );
            }
            if (!textBlock || !textBeforeWhitespace) return;

            const words = textBeforeWhitespace.split(UNICODE_WHITESPACE_REGEX).filter(Boolean);
            const lastWord = words[words.length - 1];
            if (!lastWord) return;
            const lastWordOffset = textBlock.pos + textBeforeWhitespace.lastIndexOf(lastWord);
            const tokens = tokenize(lastWord).map(
              (token) => token.toObject(defaultProtocol) as LinkToken,
            );
            if (!hasPunctuationAroundLink(tokens)) return;

            tokens
              .filter((token) => token.isLink)
              .forEach((token) => {
                const from = lastWordOffset + token.start + 1;
                const to = lastWordOffset + token.end + 1;
                if (
                  newState.schema.marks.code &&
                  newState.doc.rangeHasMark(from, to, newState.schema.marks.code)
                ) {
                  return;
                }
                if (!validate(token.value)) return;
                if (!shouldAutoLink(token.value)) return;
                if (
                  getMarksBetween(from, to, newState.doc).some(
                    (item) => item.mark.type === linkType,
                  )
                ) {
                  return;
                }
                tr.addMark(from, to, linkType.create({ href: token.href }));
              });
          });

          if (!tr.steps.length) return;
          return tr;
        },
      }),
    ];
  },
});
