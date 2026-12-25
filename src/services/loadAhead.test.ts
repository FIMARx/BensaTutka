import { describe, expect, it, vi } from 'vitest';
import { createLoadable } from '../engine/loadable';
import { loadAhead } from './loadAhead';

const none = async () => false;

describe('loadAhead', () => {
  it('loads one page after the other, so that nothing the driver does has to wait', async () => {
    let running = 0;
    let most = 0;
    const slow = vi.fn(async () => {
      most = Math.max(most, ++running);
      await Promise.resolve();
      running--;
      return 'page';
    });
    const parts = [1, 2, 3].map(() => createLoadable(slow, none));
    await loadAhead(parts, false);
    expect(parts.map((p) => p.state().value)).toEqual(['page', 'page', 'page']);
    expect(most).toBe(1);
  });

  it('loads nothing on a phone that saves data', async () => {
    const ask = vi.fn(async () => 'page');
    await loadAhead([createLoadable(ask, none)], true);
    expect(ask).not.toHaveBeenCalled();
  });

  it('stops when the connection is gone', async () => {
    const ask = vi.fn(async () => 'page');
    await loadAhead([createLoadable(() => Promise.reject(new Error('offline')), none), createLoadable(ask, none)], false);
    expect(ask).not.toHaveBeenCalled();
  });
});
