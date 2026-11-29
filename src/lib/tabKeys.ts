// Roving tabindex navigation for ARIA tablists. Home/End are required by the
// tabs pattern: they move focus and selection to the first/last tab, while the
// arrows step one tab and wrap around.
export function nextTabIndex(key: string, index: number, count: number): number | null {
  if (count <= 0) return null;
  if (key === "ArrowRight") return (index + 1) % count;
  if (key === "ArrowLeft") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}
