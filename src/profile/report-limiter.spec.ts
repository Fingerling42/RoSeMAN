import { ReportLimiter } from './report-limiter.js';

describe('ReportLimiter', () => {
  it('lets a client send the hourly allowance, then refuses until an hour passes', () => {
    let now = 1_000_000;
    const l = new ReportLimiter(2, () => now);
    expect(l.take('203.0.113.5')).toBe(true);
    expect(l.take('203.0.113.5')).toBe(true);
    expect(l.take('203.0.113.5')).toBe(false);
    expect(l.take('198.51.100.7')).toBe(true);
    now += 3600_001;
    expect(l.take('203.0.113.5')).toBe(true);
  });
});
