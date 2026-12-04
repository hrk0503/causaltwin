/**
 * @file client.ts
 * @module lib/engine/client
 *
 * Promise-based client for the engine Web Worker. UI code calls
 * `engine.request({...})` and awaits the answer; the client handles ids, routing
 * and errors. One worker per page, created lazily on first use.
 */

import type { EngineRequestBody, EngineResponse } from './protocol';

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void };

export class EngineClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, Pending>();

  /** Creates the worker on first use (never during server rendering). */
  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    // The `new URL(..., import.meta.url)` form lets the bundler emit the worker as
    // its own same-origin chunk, which the Content-Security-Policy allows.
    this.worker = new Worker(new URL('../../workers/engine.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (event: MessageEvent<EngineResponse>) => {
      const msg = event.data;
      const waiter = this.pending.get(msg.id);
      if (!waiter) return;
      this.pending.delete(msg.id);
      if (msg.ok) waiter.resolve(msg.data);
      else waiter.reject(new Error(msg.error));
    };
    this.worker.onerror = (event) => {
      // A crashed worker fails every outstanding request instead of hanging them.
      const error = new Error(event.message || 'The analysis engine stopped unexpectedly.');
      this.pending.forEach((p) => p.reject(error));
      this.pending.clear();
      this.worker?.terminate();
      this.worker = null;
    };
    return this.worker;
  }

  /** Sends a request and resolves with the worker's typed answer. */
  request<T>(body: EngineRequestBody): Promise<T> {
    const worker = this.ensureWorker();
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      worker.postMessage({ ...body, id });
    });
  }

  /** Stops the worker and rejects anything still in flight. */
  dispose(): void {
    this.pending.forEach((p) => p.reject(new Error('Engine stopped.')));
    this.pending.clear();
    this.worker?.terminate();
    this.worker = null;
  }
}
