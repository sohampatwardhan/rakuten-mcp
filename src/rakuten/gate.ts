/**
 * Spacing between calls to the public Rakuten catalog.
 */

/**
 * Serializes upstream calls and keeps a minimum gap between their starts.
 *
 * @remarks
 * The task runs while the caller still holds the queue, so only one catalog
 * request is in flight. The next caller also waits until `minIntervalMs` has
 * passed since the previous start.
 */
export class RequestGate {
  /**
   * Earliest timestamp at which the next request may start.
   */
  private nextAt = 0;

  /**
   * Tail of the queue. Rejections are swallowed here so one failed request
   * does not block later callers.
   */
  private chain: Promise<void> = Promise.resolve();

  /**
   * @param minIntervalMs - Minimum time between the start of consecutive requests.
   * @param sleep - Delay used while waiting for the next slot. Defaults to `setTimeout`.
   * @param now - Clock in milliseconds. Defaults to `Date.now`.
   */
  constructor(
    private readonly minIntervalMs: number,
    private readonly sleep: (ms: number) => Promise<void> = (ms) =>
      new Promise((resolve) => {
        setTimeout(resolve, ms);
      }),
    private readonly now: () => number = Date.now,
  ) {}

  /**
   * Runs `task` when this caller's slot is open.
   *
   * @typeParam T - Value produced by `task`.
   * @param task - Work that performs one upstream request.
   * @returns The value returned by `task`.
   * @throws Error when `task` throws. Later callers still run.
   */
  async schedule<T>(task: () => Promise<T>): Promise<T> {
    const ticket = this.chain.then(async () => {
      const wait = Math.max(0, this.nextAt - this.now());
      if (wait > 0) await this.sleep(wait);
      this.nextAt = this.now() + this.minIntervalMs;
      return await task();
    });
    this.chain = ticket.then(
      () => undefined,
      () => undefined,
    );
    return ticket;
  }
}
