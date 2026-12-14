import type { DocumentNode, TabStop, TabStopAlignment, TabStopLeader } from "./types";

const ALIGNMENTS: readonly TabStopAlignment[] = ["left", "center", "right"];
const LEADERS: readonly TabStopLeader[] = ["none", "dot"];
const MAX_TAB_STOPS = 50;
const MAX_TAB_POSITION_CM = 100;

/**
 * Read a paragraph's tab stops from its serialised attribute. Bad entries are
 * dropped rather than exported as broken TeX, and the stops are sorted by
 * position so the tabbing stops always run left to right.
 */
export function normalizeTabStops(value: unknown): TabStop[] {
  const raw = Array.isArray(value) ? value : [];
  const stops: TabStop[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const position = Number(record.position);
    if (
      !Number.isFinite(position) ||
      position <= 0 ||
      position > MAX_TAB_POSITION_CM
    ) {
      continue;
    }
    const rounded = Math.round(position * 10000) / 10000;
    if (rounded <= 0 || stops.some((stop) => Math.abs(stop.position - rounded) < 1e-6)) {
      continue;
    }
    const alignment = ALIGNMENTS.includes(record.alignment as TabStopAlignment)
      ? (record.alignment as TabStopAlignment)
      : "left";
    const leader = LEADERS.includes(record.leader as TabStopLeader)
      ? (record.leader as TabStopLeader)
      : "none";
    stops.push({ position: rounded, alignment, leader });
    if (stops.length >= MAX_TAB_STOPS) break;
  }
  return stops.sort((a, b) => a.position - b.position);
}

/** The tab stops configured on a paragraph node, if any. */
export function paragraphTabStops(node: DocumentNode): TabStop[] {
  if (node.type !== "paragraph") return [];
  return normalizeTabStops(node.attrs?.tabStops);
}
