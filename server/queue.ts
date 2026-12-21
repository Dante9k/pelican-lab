export class CapacityError extends Error {}

/** One shared, abortable admission queue across all clients. */
export class Semaphore {
  private active = 0;
  private waiters: Array<() => void> = [];
  constructor(
    private readonly limit: number,
    private readonly maxQueue = 200,
  ) {}
  async acquire(signal: AbortSignal): Promise<() => void> {
    signal.throwIfAborted();
    if (this.active >= this.limit) {
      if (this.waiters.length >= this.maxQueue)
        throw new CapacityError('服务器队列已满，请稍后重试。');
      await new Promise<void>((resolve, reject) => {
        const enter = () => {
          signal.removeEventListener('abort', abort);
          resolve();
        };
        const abort = () => {
          this.waiters = this.waiters.filter((item) => item !== enter);
          reject(signal.reason);
        };
        signal.addEventListener('abort', abort, { once: true });
        this.waiters.push(enter);
      });
    } else {
      this.active++;
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = this.waiters.shift();
      if (next) next();
      else this.active--;
    };
  }
  get size() {
    return { active: this.active, queued: this.waiters.length };
  }
}
