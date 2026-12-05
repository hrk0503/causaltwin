/**
 * @file VerdictBadge.tsx
 * @module components/twin/VerdictBadge
 *
 * One consistent chip for the experiment agent's verdict on a variable, used in
 * the graph inspector and the correlation table.
 *
 * Tones follow the palette's fixed meanings: ember = causes failure, caution
 * yellow = proven to have no effect (the decoy colour), stone = not tested,
 * and the failure itself is ember too, with a filled dot. A small dot repeats
 * the hue so the verdict still reads in a dense table at a glance; the words
 * carry the meaning for everyone else.
 */

import type { CausalVerdict } from '@/engine/causal/experiments';
import { cx } from '@/components/ui/primitives';
import { Chip } from './visual/Card';

/** Small coloured dot inside the chip (decorative; the text carries the meaning). */
function Dot({ className }: { className: string }) {
  return <span aria-hidden className={cx('h-1.5 w-1.5 shrink-0 rounded-full', className)} />;
}

/** Verdict chip for a variable; `isOutcome` marks the failure node itself. */
export function VerdictBadge({ verdict, isOutcome = false }: { verdict: CausalVerdict; isOutcome?: boolean }) {
  if (isOutcome)
    return (
      <Chip tone="ember">
        <Dot className="bg-ember-fill" />
        The failure
      </Chip>
    );
  if (verdict === 'causes-failure')
    return (
      <Chip tone="ember">
        <Dot className="bg-ember-fill" />
        Causes failure
      </Chip>
    );
  if (verdict === 'no-effect')
    return (
      <Chip tone="caution">
        <Dot className="bg-caution-fill" />
        No effect, tested
      </Chip>
    );
  return (
    <Chip tone="stone">
      <Dot className="bg-stone" />
      Not tested
    </Chip>
  );
}
