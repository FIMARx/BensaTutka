import { describe, expect, it } from 'vitest';
import { shortcutStep } from './shortcuts';

describe('Desktop keyboard shortcuts', () => {
  it('supports number keys, single-key actions, and g-chords', () => {
    const s0 = { armedAt: 0 };
    expect(shortcutStep(s0, '5', 1000).tab).toBe('lounge');
    expect(shortcutStep(s0, '/', 1000).action).toBe('search');
    expect(shortcutStep(s0, 'r', 1000).action).toBe('report');
    expect(shortcutStep(s0, '?', 1000).action).toBe('help');

    const armed = shortcutStep(s0, 'g', 1000);
    expect(armed.state.armedAt).toBe(1000);
    expect(shortcutStep(armed.state, 's', 1500).tab).toBe('settings');
    // Chord expires after 1500ms
    expect(shortcutStep(armed.state, 's', 3000).tab).toBeNull();
  });
});
