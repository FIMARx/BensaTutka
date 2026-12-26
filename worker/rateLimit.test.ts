import { describe, expect, it } from 'vitest';
import { createRateLimit, networkOf } from './rateLimit';

describe('Cloudflare Worker IPv6 /64 rate limiter', () => {
  it('groups IPv6 addresses into their /64 prefix and preserves IPv4', () => {
    expect(networkOf('91.152.44.10')).toBe('91.152.44.10');
    expect(networkOf('::ffff:91.152.44.10')).toBe('91.152.44.10');
    expect(networkOf('2001:0db8:0000:0001::1')).toBe('2001:db8:0:1::/64');
    expect(networkOf('2001:db8:0:1:abcd:1234:5678:9999')).toBe('2001:db8:0:1::/64');
  });

  it('enforces sliding window limits across the same IPv6 /64 network', () => {
    const allow = createRateLimit(2, 10_000);
    expect(allow('2001:db8:0:1::1', 1000)).toBe(true);
    expect(allow('2001:db8:0:1::99', 2000)).toBe(true);
    expect(allow('2001:db8:0:1::abcd', 3000)).toBe(false);
    expect(allow('2001:db8:0:2::1', 3000)).toBe(true);
    expect(allow('2001:db8:0:1::1', 12_000)).toBe(true);
  });
});
