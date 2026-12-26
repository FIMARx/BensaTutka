import { formatPriceNum, type Language } from '../i18n/translations';
import type { FuelType } from '../types/fuel';
import { HIGHEST_PRICE, LOWEST_PRICE } from './fuelMath';
import { describePriceProblem, parsePriceInput } from './priceReport';

export interface InlinePriceCheck {
  value: number | null;
  problem: string | null;
  /** True when the user finished typing a full 3-decimal price (e.g. "1899" or "1,899") and focus can jump to the next fuel. */
  shouldAutoAdvance: boolean;
  /** Formatted text when a shorthand 4-digit input like "1899" should snap to "1,899". */
  formattedText: string | null;
}

/**
 * Evaluates a live inline fuel input as the driver types.
 * - Typing 4 digits ("1899") automatically formats to "1,899" (FI) / "1.899" (EN) and signals auto-advance.
 * - Typing a full 3-decimal price ("1,899" or "1.899") also signals auto-advance when valid.
 * - Backspacing (prevText longer than nextText) never triggers auto-advance.
 */
export function evaluateInlinePrice(
  nextText: string,
  prevText: string,
  fuelType: FuelType,
  lang: Language
): InlinePriceCheck {
  const trimmed = nextText.trim();
  if (!trimmed) {
    return { value: null, problem: null, shouldAutoAdvance: false, formattedText: null };
  }

  const isTypingForward = nextText.length > prevText.length;
  const isFourDigits = /^\d{4}$/.test(trimmed);
  const isFullDecimal = /^\d[.,]\d{3}$/.test(trimmed);

  const parsed = parsePriceInput(trimmed);
  if (parsed === null) {
    return {
      value: null,
      problem: null,
      shouldAutoAdvance: false,
      formattedText: null,
    };
  }

  if (parsed < LOWEST_PRICE[fuelType]) {
    const showNow = isFourDigits || isFullDecimal;
    return {
      value: null,
      problem: showNow ? describePriceProblem({ fuelType, kind: 'too-low' }, lang) : null,
      shouldAutoAdvance: false,
      formattedText: null,
    };
  }

  if (parsed > HIGHEST_PRICE) {
    const showNow = isFourDigits || isFullDecimal;
    return {
      value: null,
      problem: showNow ? describePriceProblem({ fuelType, kind: 'too-high' }, lang) : null,
      shouldAutoAdvance: false,
      formattedText: null,
    };
  }

  if (isTypingForward && isFourDigits) {
    return {
      value: parsed,
      problem: null,
      shouldAutoAdvance: true,
      formattedText: formatPriceNum(parsed, lang),
    };
  }

  if (isTypingForward && isFullDecimal) {
    return {
      value: parsed,
      problem: null,
      shouldAutoAdvance: true,
      formattedText: null,
    };
  }

  return {
    value: parsed,
    problem: null,
    shouldAutoAdvance: false,
    formattedText: null,
  };
}

/** Validates a completed inline field on submit. Returns parsed number or localized error message. */
export function validateInlinePrice(
  text: string,
  fuelType: FuelType,
  lang: Language
): { value: number | null; problem: string | null } {
  const trimmed = text.trim();
  if (!trimmed) return { value: null, problem: null };

  const parsed = parsePriceInput(trimmed);
  if (parsed === null) {
    return {
      value: null,
      problem: describePriceProblem({ fuelType, kind: 'unreadable' }, lang),
    };
  }
  if (parsed < LOWEST_PRICE[fuelType]) {
    return {
      value: null,
      problem: describePriceProblem({ fuelType, kind: 'too-low' }, lang),
    };
  }
  if (parsed > HIGHEST_PRICE) {
    return {
      value: null,
      problem: describePriceProblem({ fuelType, kind: 'too-high' }, lang),
    };
  }
  return { value: parsed, problem: null };
}
