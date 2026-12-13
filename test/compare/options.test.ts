import { describe, expect, it } from 'vitest';
import { resolveCompareOptions } from '../../src/compare/options.js';
import { InvalidOptionError } from '../../src/errors.js';

describe('options', () => {
  it('fill in defaults', () => {
    expect(resolveCompareOptions()).toEqual({
      maxDeltaE: 1,
      ignoreAntialiasing: true,
      ignoreShifts: true,
      ignoreRounding: true,
    });
    // Rounding is set aside only while shift tolerance is on, unless asked either way.
    expect(resolveCompareOptions({ ignoreShifts: false }).ignoreRounding).toBe(false);
    expect(resolveCompareOptions({}, { shiftDetector: false }).ignoreRounding).toBe(false);
    expect(
      resolveCompareOptions({ ignoreShifts: false, ignoreRounding: true }).ignoreRounding,
    ).toBe(true);
  });

  it.each([
    () => resolveCompareOptions({ maxDeltaE: -0.5 }),
    () => resolveCompareOptions({ maxDeltaE: Number.NaN }),
  ])('reject values out of range (%#)', (resolve) => {
    expect(resolve).toThrow(InvalidOptionError);
  });
});
