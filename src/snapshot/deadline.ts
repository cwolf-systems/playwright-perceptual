import { InvalidOptionError } from '../errors.js';
import type { Timeout } from './types.js';

// A wait's end, kept apart from the clock it is read on: a time, or none at all. The capture
// loops work from one, so no number stands for "no limit".

/**
 * When a wait ends: at a time on the clock, or never.
 * @internal
 */
export type Deadline = { readonly kind: 'at'; readonly time: number } | { readonly kind: 'never' };

/**
 * The deadline `timeout` sets, starting `now`.
 * @internal
 */
export const deadlineAfter = (timeout: Timeout, now: number): Deadline =>
  timeout.kind === 'unlimited' ? { kind: 'never' } : { kind: 'at', time: now + timeout.ms };

/**
 * The time left before `deadline`, as the timeout for one step.
 * @internal
 */
export const timeLeft = (deadline: Deadline, now: number): Timeout =>
  deadline.kind === 'never'
    ? { kind: 'unlimited' }
    : { kind: 'limited', ms: Math.max(0, deadline.time - now) };

/**
 * Whether `deadline` has passed.
 * @internal
 */
export const passed = (deadline: Deadline, now: number): boolean =>
  deadline.kind === 'at' && now >= deadline.time;

/**
 * A pause of `ms`, cut short so that it ends by `deadline`.
 * @internal
 */
export const pauseWithin = (deadline: Deadline, ms: number, now: number): number =>
  deadline.kind === 'never' ? ms : Math.min(ms, Math.max(0, deadline.time - now));

/**
 * Throws `InvalidOptionError` unless `timeout` is a `Timeout`: unlimited, or limited to a number of
 * milliseconds of at least 0. The types say so; this is for callers they don't reach.
 * @internal
 */
export function validateTimeout(timeout: Timeout): void {
  const given: unknown = timeout;
  const kind =
    typeof given === 'object' && given !== null ? (given as { kind?: unknown }).kind : undefined;
  if (kind === 'unlimited') return;
  if (kind === 'limited') {
    const { ms } = given as { ms?: unknown };
    if (typeof ms === 'number' && ms >= 0) return;
    throw new InvalidOptionError('timeout.ms', ms, 'a number of milliseconds of at least 0');
  }
  throw new InvalidOptionError(
    'timeout',
    JSON.stringify(given),
    "{ kind: 'limited', ms } or { kind: 'unlimited' }",
  );
}
