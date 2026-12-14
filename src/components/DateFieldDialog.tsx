import { useEffect, useMemo, useState } from "react";
import Modal from "./Modal";
import {
  DATE_FIELD_FORMATS,
  formatDateField,
  isValidDateFormat,
} from "../lib/dateField";

interface DateFieldDialogProps {
  open: boolean;
  initialFormat?: string;
  editing?: boolean;
  onClose: () => void;
  onSubmit: (format: string) => void;
}

const CUSTOM_VALUE = "__custom__";

/**
 * Word's Insert ▸ Date & time dialog. The field stays live in the document:
 * the default format exports \today and any chosen format exports datetime2's
 * \DTMnow, so the PDF always prints the compile-time date.
 */
export default function DateFieldDialog({
  open,
  initialFormat = "",
  editing = false,
  onClose,
  onSubmit,
}: DateFieldDialogProps) {
  const [preset, setPreset] = useState(initialFormat);
  const [customMode, setCustomMode] = useState(
    () => !DATE_FIELD_FORMATS.some((option) => option.value === initialFormat),
  );
  const [customFormat, setCustomFormat] = useState(initialFormat);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const known = DATE_FIELD_FORMATS.some((option) => option.value === initialFormat);
    setPreset(initialFormat);
    setCustomMode(!known);
    setCustomFormat(initialFormat);
    setError(null);
  }, [initialFormat, open]);

  const value = customMode ? customFormat.trim() : preset;
  const valid = isValidDateFormat(value);
  const customInvalid = customMode && customFormat.trim().length > 0 && !valid;
  const preview = useMemo(
    () => (valid ? formatDateField(value) : "Invalid format"),
    [valid, value],
  );

  const submit = () => {
    if (!valid) {
      setError(
        "Use yyyy, yy, MMMM, MMM, MM, M, dd, d, HH, H, mm or ss with spaces, - / . , or : between them.",
      );
      return;
    }
    onSubmit(value);
    onClose();
  };

  return (
    <Modal
      open={open}
      title={editing ? "Edit date and time" : "Date and time"}
      description={"Inserts a field that shows the current date each time the document is compiled. The default uses LaTeX's \\today; a chosen format uses datetime2's \\DTMnow."}
      onClose={onClose}
      footer={
        <>
          <button className="secondary-button" type="button" onClick={onClose}>Cancel</button>
          <button
            className="primary-button"
            type="button"
            disabled={!valid}
            onClick={submit}
          >
            {editing ? "Update" : "Insert"}
          </button>
        </>
      }
    >
      <label className="dialog-field">
        <span>Format</span>
        <select
          aria-label="Date format"
          value={customMode ? CUSTOM_VALUE : preset}
          onChange={(event) => {
            const next = event.target.value;
            setError(null);
            if (next === CUSTOM_VALUE) {
              setCustomMode(true);
              setCustomFormat(preset);
              return;
            }
            setCustomMode(false);
            setPreset(next);
          }}
        >
          {DATE_FIELD_FORMATS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.value ? `${option.label} (${option.value})` : `${option.label} (\\today)`}
            </option>
          ))}
          <option value={CUSTOM_VALUE}>Custom format…</option>
        </select>
      </label>
      {customMode ? (
        <label className="dialog-field">
          <span>Format string</span>
          <input
            autoFocus
            aria-label="Custom date format"
            placeholder="yyyy-MM-dd"
            value={customFormat}
            aria-invalid={customInvalid || error ? true : undefined}
            aria-describedby={customInvalid || error ? "date-field-error" : undefined}
            onChange={(event) => {
              setCustomFormat(event.target.value);
              setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              submit();
            }}
          />
          {customInvalid ? (
            <span className="dialog-field-error" id="date-field-error" role="alert">
              Use yyyy, yy, MMMM, MMM, MM, M, dd, d, HH, H, mm or ss with spaces, - / . , or : between them.
            </span>
          ) : error ? (
            <span className="dialog-field-error" id="date-field-error" role="alert">{error}</span>
          ) : null}
        </label>
      ) : null}
      <section className="dialog-section" aria-label="Preview">
        <h3 className="dialog-section-title">Preview</h3>
        <div className="date-field" aria-live="polite">{preview}</div>
      </section>
    </Modal>
  );
}
