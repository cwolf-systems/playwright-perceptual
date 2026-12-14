/**
 * Base class for errors this package throws. A failed comparison is an assertion result, not an
 * error. Each subclass has its own `kind`: switch on it after `isPerceptualError`, and the
 * compiler checks every kind is handled.
 */
export abstract class PerceptualError extends Error {
  override name: string = 'PerceptualError';
  abstract readonly kind: PerceptualErrorKind;
}

/** An option outside its allowed range. */
export class InvalidOptionError extends PerceptualError {
  override readonly name = 'InvalidOptionError' as const;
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
  override readonly name = 'ImageSizeError' as const;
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
  override readonly name = 'InvalidImageError' as const;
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
  override readonly name = 'PngDecodeError' as const;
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

/** Reads a field of a value that may not have it. */
const field = (value: object, name: string): unknown => (value as Record<string, unknown>)[name];

const isSize = (value: unknown): boolean =>
  typeof value === 'object' &&
  value !== null &&
  typeof field(value, 'width') === 'number' &&
  typeof field(value, 'height') === 'number';

const ROLES: readonly unknown[] = ['expected', 'actual', 'image'] satisfies ImageRole[];

/**
 * Each error this package throws, by kind: its name, and whether a value has the fields that kind
 * promises. Membership is decided by this table rather than by class, so an error from a second
 * copy of the package is recognised, and a subclass from outside it is not.
 */
const MEMBERS: {
  readonly [Kind in PerceptualErrorKind]: {
    readonly name: Extract<AnyPerceptualError, { kind: Kind }>['name'];
    readonly has: (error: object) => boolean;
  };
} = {
  'invalid-option': {
    name: 'InvalidOptionError',
    has: (error) => typeof field(error, 'option') === 'string',
  },
  'image-size': {
    name: 'ImageSizeError',
    has: (error) => isSize(field(error, 'expected')) && isSize(field(error, 'actual')),
  },
  'invalid-image': {
    name: 'InvalidImageError',
    has: (error) =>
      ROLES.includes(field(error, 'role')) && typeof field(error, 'reason') === 'string',
  },
  'png-decode': { name: 'PngDecodeError', has: () => true },
};

/**
 * Whether `error` is one this package threw, narrowed so a switch on its `kind` is exhaustive: an
 * `Error` whose kind is one of the four, with that kind's name and fields.
 */
export function isPerceptualError(error: unknown): error is AnyPerceptualError {
  if (!(error instanceof Error)) return false;
  const kind = field(error, 'kind');
  if (typeof kind !== 'string' || !Object.hasOwn(MEMBERS, kind)) return false;
  const member = MEMBERS[kind as PerceptualErrorKind];
  return error.name === member.name && member.has(error);
}
