import type { Editor } from "@tiptap/react";
import { useEffect, useState } from "react";
import { MoveHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { insertTab, setTabStops, tabStopsAt } from "../editor/tabStops";
import type { TabStop, TabStopAlignment, TabStopLeader } from "../lib/types";
import IconButton from "./IconButton";
import Modal from "./Modal";

const ALIGNMENT_OPTIONS: Array<{ value: TabStopAlignment; label: string }> = [
  { value: "left", label: "Left" },
  { value: "center", label: "Center" },
  { value: "right", label: "Right" },
];

const LEADER_OPTIONS: Array<{ value: TabStopLeader; label: string }> = [
  { value: "none", label: "None" },
  { value: "dot", label: "Dot" },
];

/**
 * Word's Tabs dialog and the ribbon's tab-insertion command. Stops live on the
 * selected paragraph(s); a tab character inserted into a paragraph with stops
 * exports as a tabbing advance.
 */
export default function TabStopsControl({
  editor,
  disabled,
}: {
  editor: Editor | null;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [stops, setStops] = useState<TabStop[]>([]);
  const hasStops = tabStopsAt(editor).length > 0;

  useEffect(() => {
    if (open) setStops(tabStopsAt(editor));
  }, [open, editor]);

  const updateStop = (index: number, patch: Partial<TabStop>) =>
    setStops((current) =>
      current.map((stop, stopIndex) =>
        stopIndex === index ? { ...stop, ...patch } : stop,
      ),
    );

  const apply = () => {
    setTabStops(editor, stops);
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        className="ribbon-command wide"
        disabled={disabled || !hasStops}
        title={
          hasStops
            ? "Insert a tab character at the caret."
            : "Add a tab stop to the current paragraph first."
        }
        onClick={() => insertTab(editor)}
      >
        <MoveHorizontal size={17} />
        <span>Insert tab</span>
      </button>
      <button
        type="button"
        className="ribbon-command wide"
        disabled={disabled}
        title="Set the tab stops and leaders for the selected paragraphs."
        onClick={() => setOpen(true)}
      >
        <Pencil size={17} />
        <span>Tab stops</span>
      </button>
      <Modal
        open={open}
        title="Tab stops"
        description="Tab stops for the paragraphs you have selected."
        onClose={() => setOpen(false)}
        footer={
          <>
            <button className="secondary-button" type="button" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="primary-button" type="button" onClick={apply} disabled={!editor}>
              OK
            </button>
          </>
        }
      >
        <section className="dialog-section" aria-label="Tab stops">
          <h3 className="dialog-section-title">Stops</h3>
          {stops.length === 0 ? <p>No tab stops yet.</p> : null}
          {stops.length > 0 ? (
            <div className="tab-stops-grid">
              <div className="tab-stops-header" aria-hidden="true">
                <span>Position (cm)</span>
                <span>Alignment</span>
                <span>Leader</span>
                <span />
              </div>
              {stops.map((stop, index) => (
                <div className="tab-stop-row" key={index}>
                  <input
                    type="number"
                    min={0.1}
                    max={100}
                    step={0.1}
                    aria-label={`Tab stop ${index + 1} position (cm)`}
                    value={stop.position}
                    onChange={(event) =>
                      updateStop(index, {
                        position: Math.max(0.1, Math.min(100, Number(event.target.value) || 0.1)),
                      })
                    }
                  />
                  <select
                    aria-label={`Tab stop ${index + 1} alignment`}
                    value={stop.alignment}
                    onChange={(event) =>
                      updateStop(index, { alignment: event.target.value as TabStopAlignment })
                    }
                  >
                    {ALIGNMENT_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={`Tab stop ${index + 1} leader`}
                    value={stop.leader}
                    onChange={(event) =>
                      updateStop(index, { leader: event.target.value as TabStopLeader })
                    }
                  >
                    {LEADER_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <IconButton
                    label={`Remove tab stop ${index + 1}`}
                    compact
                    onClick={() =>
                      setStops((current) => current.filter((_, stopIndex) => stopIndex !== index))
                    }
                  >
                    <Trash2 size={14} />
                  </IconButton>
                </div>
              ))}
            </div>
          ) : null}
          <button
            type="button"
            className="secondary-button tab-stop-add"
            onClick={() =>
              setStops((current) => [
                ...current,
                {
                  position: Math.round((current[current.length - 1]?.position ?? 0) + 2),
                  alignment: "left",
                  leader: "none",
                },
              ])
            }
          >
            <Plus size={15} />
            Add tab stop
          </button>
        </section>
      </Modal>
    </>
  );
}
