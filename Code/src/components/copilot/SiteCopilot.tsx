'use client';

/**
 * @file SiteCopilot.tsx
 * @module components/copilot/SiteCopilot
 *
 * The floating copilot for pages WITHOUT an analysis (mounted once in the root
 * layout). The /twin workspace renders its own launcher wired to the live
 * conversation, so this one steps aside there, and there is never more than
 * one launcher on screen.
 */

import { usePathname } from 'next/navigation';
import { CopilotLauncher } from './CopilotLauncher';

export function SiteCopilot() {
  const pathname = usePathname();
  // The workspace owns its own, session-backed launcher.
  if (pathname?.startsWith('/twin')) return null;
  return <CopilotLauncher />;
}
