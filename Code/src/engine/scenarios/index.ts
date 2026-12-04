/**
 * @file index.ts
 * @module engine/scenarios
 *
 * Registry of built-in simulated systems. Adding a new industry (energy grid,
 * cold-chain logistics, ...) means writing one scenario file and adding it here;
 * the engine and the UI need no changes. That is the scalability contract.
 */

import { cloudScenario } from './cloud';
import { factoryScenario } from './factory';
import type { Scenario } from './scm';

/** All built-in scenarios, in the order the UI shows them. */
export const SCENARIOS: readonly Scenario[] = [factoryScenario, cloudScenario];

/** Looks up a scenario by id. Returns undefined for unknown ids (never throws). */
export function getScenario(id: string): Scenario | undefined {
  return SCENARIOS.find((s) => s.id === id);
}

export type { Scenario } from './scm';
