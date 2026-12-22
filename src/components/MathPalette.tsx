import { MATH_PALETTE } from "../lib/mathPalette";

interface MathPaletteProps {
  mode: "desmos" | "latex";
  onInsert: (text: string, caretFromEnd: number) => void;
}

export default function MathPalette({ mode, onInsert }: MathPaletteProps) {
  return (
    <div className="math-palette">
      {MATH_PALETTE.map((group) => (
        <div
          key={group.id}
          className="math-palette-group"
          role="group"
          aria-labelledby={`math-palette-${group.id}`}
        >
          <span className="math-palette-title" id={`math-palette-${group.id}`}>
            {group.title}
          </span>
          <div className="math-palette-buttons">
            {group.items.map((item) => (
              <button
                key={item.id}
                type="button"
                className="math-template math-palette-button"
                title={item.title}
                aria-label={item.ariaLabel}
                onClick={() =>
                  mode === "desmos"
                    ? onInsert(item.desmos, item.caretFromEnd)
                    : onInsert(item.latex, item.latexCaretFromEnd ?? item.caretFromEnd)
                }
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
