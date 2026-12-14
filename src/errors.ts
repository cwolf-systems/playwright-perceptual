/**
 * Base class for errors this package throws. A failed comparison is an assertion result, not an
 * error. Each subclass has its own `kind`: switch on it after `isPerceptualError`, and the
 * compiler checks every kind is handled.
 */
export abstract class PerceptualError extends Error {
  override name = 'PerceptualError';
  abstract readonly kind: PerceptualErrorKind;
}

/** An option outside its allowed range. */
export class InvalidOptionError extends PerceptualError {
  override name = 'InvalidOptionError';
  readonly kind = 'invalid-option';

  constructor(
    readonly option: string,
    readonly value: unknown,
    expected: string,
  ) {
    super(`${option} must be ${expected}, got ${String(value)}`);
  }
}

/** Two images that can't be compared pixel by pixel. */
export class ImageSizeError extends PerceptualError {
  override name = 'ImageSizeError';
  readonly kind = 'image-size';

  constructor(
    readonly expected: { readonly width: number; readonly height: number },
    readonly actual: { readonly width: number; readonly height: number },
  ) {
    super(
      `Images differ in size: expected ${expected.width}×${expected.height}, actual ${actual.width}×${actual.height}`,
    );
  }
}

/** Which image an `InvalidImageError` is about: `image` when it isn't one of a pair. */
export type ImageRole = 'expected' | 'actual' | 'image';

/** An image whose size or data can't be RGBA pixels: its pixels can't be read as it claims. */
export class InvalidImageError extends PerceptualError {
  override name = 'InvalidImageError';
  readonly kind = 'invalid-image';

  constructor(
    readonly role: ImageRole,
    readonly reason: string,
  ) {
    super(`The ${role} image is invalid: ${reason}`);
  }
}

/** Bytes that aren't a readable PNG. */
export class PngDecodeError extends PerceptualError {
  override name = 'PngDecodeError';
  readonly kind = 'png-decode';

  constructor(source: string, options: { cause: unknown }) {
    super(`Could not read ${source} as a PNG`, options);
  }
}

/** Every error this package throws, told apart by `kind`. */
export type AnyPerceptualError =
  InvalidOptionError | ImageSizeError | InvalidImageError | PngDecodeError;

/** What went wrong, one kind for each error this package throws. */
export type PerceptualErrorKind = AnyPerceptualError['kind'];

/** Whether `error` is one this package threw, narrowed so a switch on its `kind` is exhaustive. */
export function isPerceptualError(error: unknown): error is AnyPerceptualError {
  return error instanceof PerceptualError;
}
