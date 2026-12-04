/**
 * @file page.tsx
 * @module app/twin
 *
 * The workspace route. A server component that only sets metadata and renders the
 * client app; all analysis happens in the visitor's browser (Web Worker).
 */

import type { Metadata } from 'next';
import { TwinApp } from '@/components/twin/TwinApp';

export const metadata: Metadata = {
  title: 'Diagnose a failing system',
  description:
    'Interactive causal digital twin: discovers the causal graph from sensor data, runs experiments to confirm it, names the root cause and finds the smallest fix. Runs entirely in your browser.',
  alternates: { canonical: '/twin' },
};

export default function TwinPage() {
  return <TwinApp />;
}
