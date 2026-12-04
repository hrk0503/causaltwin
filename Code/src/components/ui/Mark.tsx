/**
 * @file Mark.tsx
 * @module components/ui/Mark
 *
 * The CausalTwin brand mark. A plain (server-compatible) component, so pages that
 * show the logo do not pull the interactive app into their bundle.
 */

/** The brand mark: two nodes and a directed edge, drawn in ink and ember. */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <circle cx="6" cy="7" r="3.2" fill="var(--ink)" />
      <circle cx="18" cy="17" r="3.2" fill="var(--ember)" />
      <path d="M8.6 9.2 L15.2 14.8" stroke="var(--ink)" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M15.6 11.6 L15.6 15.2 L12 15.2" fill="none" stroke="var(--ink)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
