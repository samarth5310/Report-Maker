'use strict';

class QueueFullError extends Error {
  constructor(message = 'Render queue is full. Please retry shortly.') {
    super(message);
    this.name = 'QueueFullError';
    this.code = 'QUEUE_FULL';
    this.statusCode = 503;
  }
}

class QueueTimeoutError extends Error {
  constructor(message = 'Render job timed out in queue/execution.') {
    super(message);
    this.name = 'QueueTimeoutError';
    this.code = 'COMPILE_TIMEOUT';
    this.statusCode = 504;
  }
}

function isNonRetryableError(err) {
  const code = err?.code;
  return (
    code === 'COMPILE_ERROR' ||
    code === 'COMPILE_TIMEOUT' ||
    code === 'VALIDATION_ERROR' ||
    code === 'IMAGE_ERROR' ||
    code === 'QUEUE_FULL'
  );
}

/**
 * Bounded async concurrency queue so expensive XeLaTeX compiles run
 * one or a few at a time without exhausting container CPU/RAM.
 */
class RenderQueue {
  /**
   * @param {{ concurrency?: number, maxQueue?: number, defaultTimeoutMs?: number }} [opts]
   */
  constructor(opts = {}) {
    this.concurrency = Math.max(1, Number(opts.concurrency || 2));
    this.maxQueue = Math.max(1, Number(opts.maxQueue || 20));
    this.defaultTimeoutMs = Math.max(1000, Number(opts.defaultTimeoutMs || 35000));
    this.active = 0;
    this.waiting = [];
  }

  stats() {
    return {
      active: this.active,
      queued: this.waiting.length,
      maxConcurrency: this.concurrency,
      maxQueue: this.maxQueue,
    };
  }

  /**
   * Enqueues an async task with concurrency limits, timeout, and optional single infra retry.
   *
   * @template T
   * @param {(ctx: { timedOut: boolean, attempt: number }) => Promise<T>} taskFn
   * @param {number} [timeoutMs]
   * @param {{ retryOnceOnInfraFailure?: boolean }} [opts]
   * @returns {Promise<{ value: T, attempts: number }>}
   */
  enqueue(taskFn, timeoutMs = this.defaultTimeoutMs, opts = {}) {
    if (this.waiting.length >= this.maxQueue) {
      return Promise.reject(new QueueFullError());
    }

    return new Promise((resolve, reject) => {
      this.waiting.push({
        taskFn,
        timeoutMs,
        retryOnce: Boolean(opts.retryOnceOnInfraFailure),
        resolve,
        reject,
      });
      this._drain();
    });
  }

  _drain() {
    while (this.active < this.concurrency && this.waiting.length > 0) {
      const job = this.waiting.shift();
      this.active += 1;
      this._runJob(job);
    }
  }

  async _executeWithRetry(job, state) {
    let attempts = 0;
    while (true) {
      attempts += 1;
      try {
        const value = await job.taskFn({ timedOut: state.timedOut, attempt: attempts });
        return { value, attempts };
      } catch (err) {
        const canRetry = job.retryOnce && attempts === 1 && !state.timedOut && !isNonRetryableError(err);
        if (!canRetry) {
          if (err && typeof err === 'object') {
            err.attempts = attempts;
          }
          throw err;
        }
        await new Promise((r) => setTimeout(r, 250));
      }
    }
  }

  _runJob(job) {
    let settled = false;
    const state = { timedOut: false };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      state.timedOut = true;
      job.reject(new QueueTimeoutError(`Render exceeded ${job.timeoutMs}ms limit.`));
    }, job.timeoutMs);

    this._executeWithRetry(job, state)
      .then(
        (res) => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            job.resolve(res);
          }
        },
        (err) => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            job.reject(err);
          }
        }
      )
      .finally(() => {
        this.active -= 1;
        this._drain();
      });
  }
}

module.exports = {
  RenderQueue,
  QueueFullError,
  QueueTimeoutError,
  isNonRetryableError,
};
