import { describe, expect, it } from 'vitest';
import { describeComparison, describeSize } from '../../src/compare/notes.js';

describe('notes', () => {
  it("gives the share of changed pixels, then the comparator's notes", () => {
    const comparison = { width: 10, height: 10, differing: 5, notes: ['ΔE00 above 1.'] };
    expect(describeComparison(comparison)).toBe(
      '5 pixels (5.00% of the image) changed.\nΔE00 above 1.',
    );
  });

  it('says when counting stopped early', () => {
    const comparison = {
      width: 10,
      height: 10,
      differing: 3,
      count: { kind: 'stopped' } as const,
      notes: [],
    };
    expect(describeComparison(comparison)).toBe(
      'More than 2 pixels (over 2.00% of the image) changed; counting stopped there.',
    );
  });

  it('gives an image with no pixels a share of 0%, not NaN', () => {
    const comparison = { width: 0, height: 0, differing: 0, notes: [] };
    expect(describeComparison(comparison)).toBe('0 pixels (0.00% of the image) changed.');
  });

  it('describes a change of size', () => {
    expect(describeSize({ width: 6, height: 4 }, { width: 4, height: 4 })).toBe(
      'Expected an image 6×4, got 4×4.',
    );
  });
});
