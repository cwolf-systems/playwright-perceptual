import { describe, expect, it } from 'vitest';
import type * as Errors from '../src/errors.js';
import {
  ImageSizeError,
  InvalidImageError,
  InvalidOptionError,
  isPerceptualError,
  PerceptualError,
  PngDecodeError,
  type AnyPerceptualError,
  type PerceptualErrorKind,
} from '../src/errors.js';

/** What a caller does with each kind; it stops compiling if a kind is added and not handled. */
function handle(error: AnyPerceptualError): string {
  switch (error.kind) {
    case 'invalid-option':
      return error.option;
    case 'image-size':
      return `${error.expected.width}`;
    case 'invalid-image':
      return error.role;
    case 'png-decode':
      return error.message;
  }
}

const ERRORS: readonly (readonly [AnyPerceptualError, PerceptualErrorKind])[] = [
  [new InvalidOptionError('maxDeltaE', -1, 'a number of at least 0'), 'invalid-option'],
  [new ImageSizeError({ width: 2, height: 2 }, { width: 3, height: 2 }), 'image-size'],
  [new InvalidImageError('actual', 'too short'), 'invalid-image'],
  [new PngDecodeError('baseline.png', { cause: new Error('bad') }), 'png-decode'],
];

describe('the errors', () => {
  it.each(ERRORS)('carry their kind: %s', (error, kind) => {
    expect(error.kind).toBe(kind);
    expect(error).toBeInstanceOf(PerceptualError);
  });

  it.each(ERRORS)('are recognised: %s', (error) => {
    expect(isPerceptualError(error)).toBe(true);
  });

  it('are recognised from a second copy of the package, as two installs or a bundle load it', async () => {
    const copy = (await import(
      /* @vite-ignore */ new URL('../src/errors.ts?copy', import.meta.url).href
    )) as typeof Errors;
    const error = new copy.InvalidOptionError('timeout', -1, 'a number of milliseconds');
    expect(error).not.toBeInstanceOf(PerceptualError);
    expect(isPerceptualError(error)).toBe(true);
  });

  it('refuse a subclass from outside the package, even one that borrows a kind', () => {
    class Borrowed extends PerceptualError {
      readonly kind = 'invalid-option' as const;
    }
    class Disguised extends PerceptualError {
      override name = 'InvalidOptionError';
      readonly kind = 'invalid-option' as const;
    }
    // Neither has the option an InvalidOptionError promises, which a caller would read.
    expect(isPerceptualError(new Borrowed('x'))).toBe(false);
    expect(isPerceptualError(new Disguised('x'))).toBe(false);
    expect(isPerceptualError({ name: 'PngDecodeError', kind: 'png-decode' })).toBe(false);
  });

  it('narrow by kind once recognised, so each kind reads its own fields', () => {
    const caught: unknown = new InvalidOptionError('timeout', -1, 'a number of milliseconds');
    expect(isPerceptualError(caught) ? handle(caught) : 'other').toBe('timeout');
    expect(isPerceptualError(new RangeError('x'))).toBe(false);
  });
});
