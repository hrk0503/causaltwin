/**
 * @file cloud.ts
 * @module engine/scenarios/cloud
 *
 * Scenario: "Checkout API — p99 latency SLO breaches".
 *
 * THE STORY
 * ---------
 * An e-commerce checkout service starts breaching its latency SLO. The on-call
 * dashboard lights up log volume and garbage-collection pauses, both of which track
 * the breaches closely. Halfway through the run, a configuration deploy quietly
 * cut the cache TTL from 300 s to 120 s: the cache hit rate dropped, the database
 * took the extra load, and p99 latency crossed the line.
 *
 * Decoys: log volume (driven by traffic only) and GC pauses (a symptom of pod CPU,
 * with no effect of their own on latency in this system).
 *
 * TRUE MECHANISMS
 * ---------------
 *   campaign       -> traffic
 *   traffic        -> replicas, cache_hit_rate, db_cpu, pod_cpu, log_volume
 *   cache_ttl      -> cache_hit_rate
 *   replicas       -> pod_cpu
 *   cache_hit_rate -> db_cpu
 *   pod_cpu        -> gc_pause, latency
 *   db_cpu         -> latency
 *   latency        -> slo_breach
 */

import { sigmoid } from '../core/stats';
import type { EventRecord } from '../core/types';
import type { Scenario } from './scm';

/** Fraction of the run at which the bad configuration deploy happens. */
const DEPLOY_AT = 0.55;

export const cloudScenario: Scenario = {
  id: 'checkout-api',
  name: 'Checkout API · latency SLO',
  tagline: 'Logs and GC pauses spike with every breach. Are they the problem?',
  description:
    'An e-commerce checkout service is breaching its p99 latency SLO. Log volume and GC pauses rise with every ' +
    'breach, but are they causes or symptoms? CausalTwin learns the graph from 11 signals and a deploy log, and ' +
    'finds the smallest configuration change that brings breaches back down.',
  outcomeId: 'slo_breach',
  defaultSamples: 3000,
  decoys: ['log_volume', 'gc_pause'],
  variables: [
    {
      id: 'campaign',
      label: 'Marketing campaign',
      unit: '',
      kind: 'event',
      binary: true,
      actionable: false,
      description: 'Event stream: 1 while a marketing push is live.',
      min: 0,
      max: 1,
    },
    { id: 'traffic', label: 'Traffic', unit: 'req/s', kind: 'environment', actionable: false, description: 'Incoming checkout requests per second.', min: 0 },
    { id: 'cache_ttl', label: 'Cache TTL', unit: 's', kind: 'control', actionable: true, description: 'Time-to-live of cached cart and price lookups.', min: 10, max: 900 },
    { id: 'replicas', label: 'Pod replicas', unit: 'pods', kind: 'control', actionable: true, description: 'Number of API pods (autoscaled on traffic).', min: 2, max: 40 },
    { id: 'cache_hit_rate', label: 'Cache hit rate', unit: '%', kind: 'sensor', actionable: false, description: 'Share of lookups served from cache.', min: 0, max: 100 },
    {
      id: 'log_volume',
      label: 'Log volume',
      unit: 'MB/min',
      kind: 'sensor',
      actionable: true,
      description: 'Application log output. Can be reduced by lowering the log level.',
      min: 0,
    },
    { id: 'pod_cpu', label: 'Pod CPU', unit: '%', kind: 'sensor', actionable: false, description: 'Average CPU utilisation across API pods.', min: 0, max: 100 },
    { id: 'db_cpu', label: 'Database CPU', unit: '%', kind: 'sensor', actionable: false, description: 'CPU utilisation of the primary database.', min: 0, max: 100 },
    { id: 'gc_pause', label: 'GC pause', unit: 'ms', kind: 'sensor', actionable: true, description: 'Garbage-collection pause time. Can be tuned with JVM flags.', min: 0 },
    { id: 'latency', label: 'p99 latency', unit: 'ms', kind: 'sensor', actionable: false, description: '99th-percentile checkout latency.', min: 0 },
    {
      id: 'slo_breach',
      label: 'SLO breach',
      unit: '',
      kind: 'outcome',
      binary: true,
      actionable: false,
      description: '1 when the minute breaches the 99th-percentile latency SLO.',
      min: 0,
      max: 1,
    },
  ],
  mechanisms: {
    // Campaigns start ~every 8 h and last ~2 h.
    campaign: {
      parents: [],
      compute: ({ prev, rng }) => {
        const on = (prev?.campaign ?? 0) === 1;
        return on ? (rng.bernoulli(1 / 120) ? 0 : 1) : rng.bernoulli(1 / 480) ? 1 : 0;
      },
    },
    // A campaign adds ~320 req/s: survivable with a healthy cache, painful without
    // one (so campaigns explain bursts, while the deploy explains the trend).
    traffic: {
      parents: ['campaign'],
      compute: ({ v, t, rng }) => 900 + 320 * v.campaign + 140 * Math.sin((2 * Math.PI * t) / 360) + rng.normal(0, 70),
    },
    // The deploy: TTL drops from ~300 s to ~120 s at DEPLOY_AT of the run.
    cache_ttl: {
      parents: [],
      compute: ({ t, n, rng }) => (t < DEPLOY_AT * n ? 300 : 120) + rng.normal(0, 25),
    },
    // Autoscaler adds a pod per ~150 req/s.
    replicas: {
      parents: ['traffic'],
      compute: ({ v, rng }) => 4 + v.traffic / 150 + rng.normal(0, 0.8),
    },
    cache_hit_rate: {
      parents: ['cache_ttl', 'traffic'],
      compute: ({ v, rng }) => 52 + 0.09 * v.cache_ttl - 0.012 * (v.traffic - 900) + rng.normal(0, 2.5),
    },
    log_volume: {
      parents: ['traffic'],
      compute: ({ v, rng }) => 30 + 0.045 * v.traffic + rng.normal(0, 3),
    },
    pod_cpu: {
      parents: ['traffic', 'replicas'],
      compute: ({ v, rng }) => 35 + 0.06 * (v.traffic - 900) - 2.6 * (v.replicas - 10) + rng.normal(0, 3),
    },
    db_cpu: {
      parents: ['traffic', 'cache_hit_rate'],
      compute: ({ v, rng }) => 45 + 0.05 * (v.traffic - 900) - 1.1 * (v.cache_hit_rate - 75) + rng.normal(0, 3),
    },
    // GC pauses follow CPU pressure; they are a symptom here, not a cause.
    gc_pause: {
      parents: ['pod_cpu'],
      compute: ({ v, rng }) => 12 + 0.9 * v.pod_cpu + rng.normal(0, 4),
    },
    latency: {
      parents: ['db_cpu', 'pod_cpu'],
      compute: ({ v, rng }) => 160 + 3.1 * v.db_cpu + 1.6 * v.pod_cpu + rng.normal(0, 14),
    },
    slo_breach: {
      parents: ['latency'],
      compute: ({ v, rng }) => (rng.bernoulli(sigmoid((v.latency - 445) / 14)) ? 1 : 0),
    },
  },
  describeEvents: (columns) => {
    const events: EventRecord[] = [];
    const n = columns.slo_breach.length;
    events.push({ t: Math.floor(DEPLOY_AT * n), type: 'deploy', detail: 'Config deploy v2.14 (cache settings)' });
    for (let t = 0; t < n; t++) {
      if (columns.campaign[t] === 1 && (t === 0 || columns.campaign[t - 1] === 0)) events.push({ t, type: 'campaign', detail: 'Marketing campaign started' });
      if (columns.slo_breach[t] === 1 && (t === 0 || columns.slo_breach[t - 1] === 0)) events.push({ t, type: 'failure', detail: 'p99 latency SLO breached' });
    }
    return events.sort((a, b) => a.t - b.t);
  },
};
