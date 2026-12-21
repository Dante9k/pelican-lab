import { describe, expect, it } from 'vitest';
import { CapacityError, Semaphore } from '../server/queue';

describe('bounded abortable scheduler', () => {
  it('holds the configured concurrency and hands slots to queued requests', async () => {
    const queue = new Semaphore(2);
    const signal = new AbortController().signal;
    const first = await queue.acquire(signal),
      second = await queue.acquire(signal);
    let admitted = false;
    const third = queue.acquire(signal).then((release) => {
      admitted = true;
      return release;
    });
    await Promise.resolve();
    expect(admitted).toBe(false);
    expect(queue.size).toEqual({ active: 2, queued: 1 });
    first();
    const releaseThird = await third;
    expect(admitted).toBe(true);
    expect(queue.size.active).toBe(2);
    second();
    releaseThird();
    releaseThird();
    expect(queue.size).toEqual({ active: 0, queued: 0 });
  });
  it('removes aborted waiters and rejects queue overflow', async () => {
    const queue = new Semaphore(1, 1);
    const controller = new AbortController();
    const release = await queue.acquire(new AbortController().signal);
    const waiter = queue.acquire(controller.signal);
    await expect(queue.acquire(new AbortController().signal)).rejects.toBeInstanceOf(CapacityError);
    controller.abort();
    await expect(waiter).rejects.toBeTruthy();
    expect(queue.size.queued).toBe(0);
    release();
    expect(queue.size.active).toBe(0);
  });
});
