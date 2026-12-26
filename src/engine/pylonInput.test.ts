import { describe, expect, it } from 'vitest';
import { evaluateInlinePrice, validateInlinePrice } from './pylonInput';

describe('evaluateInlinePrice', () => {
  it('auto-formats 4 digits and advances forward on valid Finnish prices', () => {
    const res = evaluateInlinePrice('1899', '189', '95E10', 'fi');
    expect(res.value).toBe(1.899);
    expect(res.formattedText).toBe('1,899');
    expect(res.shouldAutoAdvance).toBe(true);
    expect(res.problem).toBeNull();
  });

  it('auto-advances when typing a full 3-decimal price in EN', () => {
    const res = evaluateInlinePrice('1.749', '1.74', 'diesel', 'en');
    expect(res.value).toBe(1.749);
    expect(res.formattedText).toBeNull();
    expect(res.shouldAutoAdvance).toBe(true);
  });

  it('never auto-advances when backspacing', () => {
    const res = evaluateInlinePrice('1,899', '1,8990', '95E10', 'fi');
    expect(res.shouldAutoAdvance).toBe(false);
  });

  it('flags out-of-range prices without advancing', () => {
    const tooHigh = evaluateInlinePrice('5999', '599', '95E10', 'fi');
    expect(tooHigh.value).toBeNull();
    expect(tooHigh.shouldAutoAdvance).toBe(false);
    expect(tooHigh.problem).toBeTruthy();

    const tooLow = evaluateInlinePrice('0499', '049', '95E10', 'en');
    expect(tooLow.value).toBeNull();
    expect(tooLow.shouldAutoAdvance).toBe(false);
    expect(tooLow.problem).toBeTruthy();
  });

  it('validates incomplete or malformed prices cleanly on submit', () => {
    expect(validateInlinePrice('abc', '95E10', 'en').problem).toBeTruthy();
    expect(validateInlinePrice('1,949', '98E5', 'fi')).toEqual({ value: 1.949, problem: null });
    expect(validateInlinePrice('', 'diesel', 'fi')).toEqual({ value: null, problem: null });
  });
});
