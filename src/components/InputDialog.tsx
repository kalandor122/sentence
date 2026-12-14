import { useEffect, useId, useState } from "react";
import Modal from "./Modal";

interface InputDialogProps {
  open: boolean;
  title: string;
  description?: string;
  label: string;
  initialValue?: string;
  placeholder?: string;
  // Optional second field, used for a footnote's custom mark. It is trimmed;
  // when the field is shown but left blank, onSubmit receives an empty string.
  secondaryLabel?: string;
  secondaryPlaceholder?: string;
  initialSecondaryValue?: string;
  suggestions?: string[];
  confirmLabel?: string;
  multiline?: boolean;
  validate?: (value: string) => string | null;
  removeLabel?: string;
  onRemove?: () => void;
  onClose: () => void;
  onSubmit: (value: string, secondaryValue?: string) => void;
}

export default function InputDialog({
  open,
  title,
  description,
  label,
  initialValue = "",
  placeholder,
  secondaryLabel,
  secondaryPlaceholder,
  initialSecondaryValue = "",
  suggestions,
  confirmLabel = "Insert",
  multiline = false,
  validate,
  removeLabel,
  onRemove,
  onClose,
  onSubmit,
}: InputDialogProps) {
  const [value, setValue] = useState(initialValue);
  const [secondary, setSecondary] = useState(initialSecondaryValue);
  const [error, setError] = useState<string | null>(null);
  const suggestionsId = useId();
  const hasSuggestions = Boolean(suggestions && suggestions.length > 0);

  useEffect(() => {
    if (open) {
      setValue(initialValue);
      setSecondary(initialSecondaryValue);
      setError(null);
    }
  }, [initialSecondaryValue, initialValue, open]);

  const change = (next: string) => {
    setValue(next);
    setError(null);
  };

  const submit = () => {
    if (!value.trim()) return;
    const message = validate?.(value.trim()) ?? null;
    if (message) {
      setError(message);
      return;
    }
    onSubmit(value.trim(), secondaryLabel ? secondary.trim() : undefined);
    onClose();
  };

  return (
    <Modal
      open={open}
      title={title}
      description={description}
      onClose={onClose}
      footer={
        <>
          {removeLabel && onRemove ? (
            <button className="secondary-button" type="button" onClick={onRemove}>{removeLabel}</button>
          ) : null}
          <button className="secondary-button" type="button" onClick={onClose}>Cancel</button>
          <button className="primary-button" type="button" disabled={!value.trim()} onClick={submit}>{confirmLabel}</button>
        </>
      }
    >
      <label className="dialog-field">
        <span>{label}</span>
        {multiline ? (
          <textarea
            autoFocus
            value={value}
            placeholder={placeholder}
            rows={4}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "input-dialog-error" : undefined}
            onChange={(event) => change(event.target.value)}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === "Enter") submit();
            }}
          />
        ) : (
          <input
            autoFocus
            value={value}
            placeholder={placeholder}
            list={hasSuggestions ? suggestionsId : undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "input-dialog-error" : undefined}
            onChange={(event) => change(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                // Keep the keypress from reaching the editor once the dialog
                // closes and focus returns; it would split the block there.
                event.preventDefault();
                submit();
              }
            }}
          />
        )}
        {error ? <span className="dialog-field-error" id="input-dialog-error" role="alert">{error}</span> : null}
      </label>
      {secondaryLabel ? (
        <label className="dialog-field">
          <span>{secondaryLabel}</span>
          <input
            value={secondary}
            placeholder={secondaryPlaceholder}
            onChange={(event) => setSecondary(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                submit();
              }
            }}
          />
        </label>
      ) : null}
      {hasSuggestions ? (
        <datalist id={suggestionsId}>
          {suggestions?.map((suggestion) => <option key={suggestion} value={suggestion} />)}
        </datalist>
      ) : null}
    </Modal>
  );
}
