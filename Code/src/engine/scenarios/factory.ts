/**
 * @file factory.ts
 * @module engine/scenarios/factory
 *
 * Scenario: "CNC Line 4 — spindle overheat trips".
 *
 * THE STORY (what the demo reveals)
 * ---------------------------------
 * A CNC machining line keeps tripping on bearing overheat. The vibration alarm is
 * screaming and every dashboard ranks vibration as the No. 1 predictor of failure.
 * The maintenance team is about to spend a week fitting vibration dampers.
 *
 * The real chain is different: the coolant pump is slowly wearing out, coolant flow
 * is falling, and the spindle bearing runs hotter. During rush orders the line runs
 * faster, which raises BOTH vibration (harmless) and motor current (heat). Vibration
 * is a bystander: correlated with failure through a common cause, with zero causal
 * effect. Coolant pressure is a second decoy: it merely mirrors coolant flow.
 *
 * TRUE MECHANISMS (hidden from discovery, used only for scoring)
 * --------------------------------------------------------------
 *   rush_order      -> load
 *   load            -> spindle_speed, motor_current
 *   spindle_speed   -> motor_current, vibration          (vibration = DECOY)
 *   coolant_flow    -> coolant_pressure, bearing_temp    (pressure  = DECOY)
 *   ambient_temp    -> bearing_temp
 *   motor_current   -> bearing_temp
 *   bearing_temp    -> failure
 *
 * All mechanisms are linear with Gaussian noise except the failure trip, which is
 * logistic in bearing temperature. Coefficients are chosen to be physically
 * plausible, not fitted to any real machine; the UI says so.
 */

import { sigmoid } from '../core/stats';
import type { EventRecord } from '../core/types';
import type { Scenario } from './scm';

/** One sample = one minute of operation. */
const HVAC_CYCLE_MINUTES = 240;

export const factoryScenario: Scenario = {
  id: 'cnc-line-4',
  name: 'CNC Line 4 · spindle overheat',
  tagline: 'Vibration alarms everywhere. Is vibration really the cause?',
  description:
    'A machining line keeps tripping on bearing overheat. Vibration is the top correlated signal, ' +
    'but is it the cause? CausalTwin learns the causal graph from 9 signals and an event log, tests ' +
    'its own hypotheses with experiments on the digital twin, and finds the smallest fix.',
  outcomeId: 'failure',
  defaultSamples: 3000,
  decoys: ['vibration', 'coolant_pressure'],
  variables: [
    {
      id: 'rush_order',
      label: 'Rush order',
      unit: '',
      kind: 'event',
      binary: true,
      actionable: false,
      description: 'Event stream from the ERP: 1 while a rush order is being produced.',
      min: 0,
      max: 1,
    },
    {
      id: 'ambient_temp',
      label: 'Ambient temperature',
      unit: '°C',
      kind: 'environment',
      actionable: false,
      description: 'Shop-floor air temperature. Follows the 4-hour HVAC cycle.',
    },
    {
      id: 'load',
      label: 'Production load',
      unit: '%',
      kind: 'control',
      actionable: true,
      description: 'Throughput set-point of the line, as a share of rated capacity.',
      min: 10,
      max: 100,
    },
    {
      id: 'coolant_flow',
      label: 'Coolant flow',
      unit: 'L/min',
      kind: 'control',
      actionable: true,
      description: 'Coolant pump delivery to the spindle. The pump is slowly wearing out.',
      min: 5,
      max: 60,
    },
    {
      id: 'spindle_speed',
      label: 'Spindle speed',
      unit: 'rpm',
      kind: 'control',
      actionable: true,
      description: 'Spindle rotation speed. Operators raise it when load is high.',
      min: 2000,
      max: 14000,
    },
    {
      id: 'coolant_pressure',
      label: 'Coolant pressure',
      unit: 'bar',
      kind: 'sensor',
      actionable: true,
      description: 'Line pressure after the pump. Can be raised with a regulator valve.',
      min: 0,
      max: 10,
    },
    {
      id: 'motor_current',
      label: 'Motor current',
      unit: 'A',
      kind: 'sensor',
      actionable: false,
      description: 'Spindle motor current draw; heat is generated in proportion.',
      min: 0,
    },
    {
      id: 'vibration',
      label: 'Vibration',
      unit: 'mm/s',
      kind: 'sensor',
      actionable: true,
      description: 'RMS vibration at the spindle housing. Can be reduced with dampers.',
      min: 0,
    },
    {
      id: 'bearing_temp',
      label: 'Bearing temperature',
      unit: '°C',
      kind: 'sensor',
      actionable: false,
      description: 'Temperature of the front spindle bearing.',
    },
    {
      id: 'failure',
      label: 'Overheat trip',
      unit: '',
      kind: 'outcome',
      binary: true,
      actionable: false,
      description: '1 when the bearing over-temperature protection trips in that minute.',
      min: 0,
      max: 1,
    },
  ],
  mechanisms: {
    // Two-state Markov chain: a rush order starts ~once every 6 h and lasts ~100 min.
    rush_order: {
      parents: [],
      compute: ({ prev, rng }) => {
        const wasOn = (prev?.rush_order ?? 0) === 1;
        return wasOn ? (rng.bernoulli(1 / 100) ? 0 : 1) : rng.bernoulli(1 / 360) ? 1 : 0;
      },
    },
    // HVAC duty cycle (4 h) plus sensor noise.
    ambient_temp: {
      parents: [],
      compute: ({ t, rng }) => 24 + 3 * Math.sin((2 * Math.PI * t) / HVAC_CYCLE_MINUTES) + rng.normal(0, 0.8),
    },
    // Base load, +22 points during rush orders, a slow shift pattern and noise.
    load: {
      parents: ['rush_order'],
      compute: ({ v, t, rng }) => 60 + 22 * v.rush_order + 5 * Math.sin((2 * Math.PI * t) / 480) + rng.normal(0, 5),
    },
    // Pump wear: flow decays ~12 L/min across the run, plus noise.
    coolant_flow: {
      parents: [],
      compute: ({ t, n, rng }) => 44 - 12 * (t / n) + rng.normal(0, 2.2),
    },
    // Operators raise spindle speed by ~40 rpm per load point.
    spindle_speed: {
      parents: ['load'],
      compute: ({ v, rng }) => 8000 + 40 * (v.load - 60) + rng.normal(0, 250),
    },
    // Pressure only mirrors flow through the pipe resistance. DECOY.
    coolant_pressure: {
      parents: ['coolant_flow'],
      compute: ({ v, rng }) => 1.2 + 0.09 * v.coolant_flow + rng.normal(0, 0.12),
    },
    // Electrical load grows with throughput and speed.
    motor_current: {
      parents: ['load', 'spindle_speed'],
      compute: ({ v, rng }) => 12 + 0.18 * (v.load - 60) + 0.0009 * (v.spindle_speed - 8000) + rng.normal(0, 0.8),
    },
    // Vibration is driven by speed only. It has NO path to the bearing heat. DECOY.
    vibration: {
      parents: ['spindle_speed'],
      compute: ({ v, rng }) => 2.2 + 0.0011 * (v.spindle_speed - 8000) + rng.normal(0, 0.2),
    },
    // Heat balance: current heats, coolant removes heat, ambient sets the baseline.
    bearing_temp: {
      parents: ['motor_current', 'ambient_temp', 'coolant_flow'],
      compute: ({ v, rng }) =>
        58 + 2.4 * (v.motor_current - 12) + 0.8 * (v.ambient_temp - 24) - 1.2 * (v.coolant_flow - 37) + rng.normal(0, 1.8),
    },
    // Protection trips with a logistic probability in bearing temperature.
    failure: {
      parents: ['bearing_temp'],
      compute: ({ v, rng }) => (rng.bernoulli(sigmoid((v.bearing_temp - 66.5) / 2)) ? 1 : 0),
    },
  },
  describeEvents: (columns) => {
    const events: EventRecord[] = [];
    const rush = columns.rush_order;
    const failure = columns.failure;
    for (let t = 0; t < rush.length; t++) {
      // Emit an event on each rising edge of the rush-order indicator.
      if (rush[t] === 1 && (t === 0 || rush[t - 1] === 0)) {
        events.push({ t, type: 'rush_order', detail: 'Rush order started (ERP)' });
      }
      // Emit a trip event on each rising edge of the failure indicator.
      if (failure[t] === 1 && (t === 0 || failure[t - 1] === 0)) {
        events.push({ t, type: 'failure', detail: 'Bearing over-temperature trip' });
      }
    }
    return events;
  },
};
