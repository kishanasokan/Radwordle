import { describe, expect, it } from 'vitest';
import { findNetworkAddress } from '../../e2e/fixtures/fakeSupabase.mjs';

/** `pnpm dev:phone` runs the site at this address, so a wrong one means the phone can't open it. */
const ip = (address: string, internal = false) => ({ address, internal, family: 'IPv4' });

describe('findNetworkAddress', () => {
  it("finds a Mac's Wi-Fi address and skips its VPN", () => {
    const mac = {
      lo0: [ip('127.0.0.1', true)],
      utun3: [ip('10.8.0.2')],
      en0: [{ address: 'fe80::1', internal: false, family: 'IPv6' }, ip('192.168.1.20')],
      bridge100: [ip('192.168.64.1')],
    };
    expect(findNetworkAddress(mac)).toBe('192.168.1.20');
  });

  it('skips a connection that never got an address from the network', () => {
    expect(findNetworkAddress({ en0: [ip('169.254.10.4')], en5: [ip('192.168.1.21')] })).toBe('192.168.1.21');
  });

  it('finds nothing without a network', () => {
    expect(findNetworkAddress({ lo0: [ip('127.0.0.1', true)] })).toBeUndefined();
  });
});
