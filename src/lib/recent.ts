export const RECENT_PROJECTS_KEY = "sentence.recent";

// The recent-projects list is auxiliary. A blocked or full storage quota here
// must never turn a document whose workspace snapshot was written into an
// unsaved document, so failures are ignored; the next save retries the write.
export function writeRecentProjects(projects: unknown): void {
  try {
    localStorage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(projects));
  } catch {
    // Nothing to report: the document itself is already persisted.
  }
}
