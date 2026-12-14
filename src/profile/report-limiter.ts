import { createHash, randomBytes } from 'node:crypto';

/**
 * Reports per client per hour, in memory. The client address is only hashed with a salt that
 * lives as long as the process, and nothing about the reporter reaches the database.
 */
export class ReportLimiter {
  private readonly salt = randomBytes(16);
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly perHour: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** True and counted when the client may send one more report. */
  take(client: string): boolean {
    const key = createHash('sha256')
      .update(this.salt)
      .update(client)
      .digest('base64');
    const since = this.now() - 3600_000;
    const recent = (this.hits.get(key) ?? []).filter((t) => t > since);
    if (recent.length >= this.perHour) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(this.now());
    this.hits.set(key, recent);
    if (this.hits.size > 10_000) this.prune(since);
    return true;
  }

  private prune(since: number): void {
    for (const [k, ts] of this.hits)
      if (!ts.some((t) => t > since)) this.hits.delete(k);
  }
}
