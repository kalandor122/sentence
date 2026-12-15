import type { DocumentStatistics } from "../lib/types";
import Modal from "./Modal";

interface StatisticsDialogProps {
  open: boolean;
  statistics: DocumentStatistics;
  onClose: () => void;
}

function amount(value: number): string {
  return value.toLocaleString("en-US");
}

function readingTime(minutes: number): string {
  if (minutes <= 0) return "0 min";
  return `${amount(minutes)} ${minutes === 1 ? "minute" : "minutes"}`;
}

export default function StatisticsDialog({
  open,
  statistics,
  onClose,
}: StatisticsDialogProps) {
  return (
    <Modal
      open={open}
      title="Word Count"
      description="Computed from the document; opening this dialog does not change the LaTeX source."
      onClose={onClose}
      footer={
        <button className="primary-button" type="button" onClick={onClose}>
          Close
        </button>
      }
    >
      <dl className="statistics-list" aria-label="Document statistics">
        <dt>Pages</dt>
        <dd>{amount(statistics.pages)}</dd>
        <dt>Words</dt>
        <dd>{amount(statistics.words)}</dd>
        <dt>Characters (no spaces)</dt>
        <dd>{amount(statistics.charactersNoSpaces)}</dd>
        <dt>Characters (with spaces)</dt>
        <dd>{amount(statistics.charactersWithSpaces)}</dd>
        <dt>Paragraphs</dt>
        <dd>{amount(statistics.paragraphs)}</dd>
        <dt>Reading time</dt>
        <dd>{readingTime(statistics.readingTimeMinutes)}</dd>
      </dl>
      <p className="statistics-note">Reading time is estimated at 200 words per minute.</p>
    </Modal>
  );
}
