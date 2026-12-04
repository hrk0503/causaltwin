/**
 * @file VerdictBadge.tsx
 * @module components/twin/VerdictBadge
 *
 * One consistent badge for the experiment agent's verdict on a variable, used in
 * the inspector, the correlation table and the fix list.
 */

import type { CausalVerdict } from '@/engine/causal/experiments';
import { Badge } from '@/components/ui/primitives';

export function VerdictBadge({ verdict, isOutcome = false }: { verdict: CausalVerdict; isOutcome?: boolean }) {
  if (isOutcome) return <Badge tone="ink">the failure</Badge>;
  if (verdict === 'causes-failure') return <Badge tone="ember">causes failure</Badge>;
  if (verdict === 'no-effect') return <Badge tone="stone">no effect, tested</Badge>;
  return <Badge tone="stone">not tested</Badge>;
}
