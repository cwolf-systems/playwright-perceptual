import { encodePng, type RgbaImage } from '../image/index.js';
import {
  describeComparison,
  describeSize,
  type Comparison,
  type DiffedComparison,
  type ImageComparator,
} from '../compare/index.js';
import type { Timeout, Tolerance, UpdateMode } from './types.js';
import {
  captureDifferent,
  captureStable,
  shotOf,
  type Capture,
  type Clock,
  type Judge,
  type Shot,
  type Wait,
} from './capture.js';
import { validateTimeout } from './deadline.js';
import { decide } from './policy.js';
import type { Artifact, ScreenshotSource, SnapshotStore } from './ports.js';
import { judgeWith } from './tolerance.js';

export interface MatchRequest {
  readonly source: ScreenshotSource;
  readonly store: SnapshotStore;
  readonly comparator: ImageComparator;
  readonly tolerance: Tolerance;
  readonly mode: UpdateMode;
}

/**
 * What `.not` needs to look for a difference: no update mode, since it never writes.
 * @internal
 */
export type DifferenceRequest = Omit<MatchRequest, 'mode'>;

/** @internal */
export interface DifferenceResult {
  /** Whether the screenshot differs from its baseline beyond the tolerance. */
  readonly differs: boolean;
  /** Why it doesn't, for the failure message; empty when it does. */
  readonly message: string;
}

export interface MatchResult {
  readonly pass: boolean;
  readonly message: string;
  readonly wroteBaseline: boolean;
  /** Progress lines for Playwright's call log. */
  readonly log: readonly string[];
}

/** Two images compared, kept so the diff image can be painted only when it is needed. */
interface Pair {
  readonly expected: RgbaImage;
  readonly actual: RgbaImage;
}

/** What the screenshot turned out to be, with what a failure shows for it. */
type Outcome =
  | { readonly situation: 'missing' }
  | { readonly situation: 'matching' }
  | { readonly situation: 'different'; readonly pair: Pair }
  | { readonly situation: 'resized'; readonly baseline: RgbaImage }
  /** The last two screenshots were compared, and differ. */
  | { readonly situation: 'unstable'; readonly pair: Pair }
  /** The last two screenshots differ in size, so there is no comparison to show. */
  | { readonly situation: 'unstable-size' };

/** The baseline as it stands: absent, present but unread, or decoded. */
type Baseline =
  | { readonly kind: 'absent' }
  | { readonly kind: 'unread' }
  | { readonly kind: 'read'; readonly baseline: Shot };

function classify(capture: Capture, stored: Baseline, judge: Judge): Outcome {
  switch (capture.kind) {
    case 'unstable':
      // The capture loop has already judged the last two screenshots against each other.
      return capture.last.kind === 'compared'
        ? {
            situation: 'unstable',
            pair: { expected: capture.previous.image, actual: capture.shot.image },
          }
        : { situation: 'unstable-size' };
    case 'matched':
      return { situation: 'matching' };
    case 'stable': {
      if (stored.kind === 'absent') return { situation: 'missing' };
      // Only 'all' leaves a baseline unread, and it replaces the baseline whatever it holds.
      if (stored.kind === 'unread') return { situation: 'matching' };
      const baseline = stored.baseline.image;
      const judgement = judge(baseline, capture.shot.image);
      if (judgement.kind === 'resized') return { situation: 'resized', baseline };
      return judgement.agrees
        ? { situation: 'matching' }
        : { situation: 'different', pair: { expected: baseline, actual: capture.shot.image } };
    }
  }
}

/** The full comparison of a pair, for its diff image and its message. */
type Compare = (pair: Pair) => Comparison;

function describe(outcome: Outcome, shot: Shot, request: MatchRequest, compare: Compare): string {
  const { store, source } = request;
  const unstable = `Screenshots kept changing for ${spent(source.timeout)}.`;
  switch (outcome.situation) {
    case 'missing':
      return `A baseline didn't exist at ${store.location}; wrote the actual screenshot.`;
    case 'matching':
      return 'The screenshot matches its baseline.';
    case 'different':
      return describeComparison(compare(outcome.pair));
    case 'resized':
      return describeSize(outcome.baseline, shot.image);
    case 'unstable':
      return `${unstable}\nThe last two:\n${describeComparison(compare(outcome.pair))}`;
    case 'unstable-size':
      return unstable;
  }
}

/** The pair whose diff image a failure shows, if it has one. */
function diffPair(outcome: Outcome): Pair | null {
  switch (outcome.situation) {
    case 'different':
    case 'unstable':
      return outcome.pair;
    case 'missing':
    case 'matching':
    case 'resized':
    case 'unstable-size':
      return null;
  }
}

/** A whole wait, for messages; only a limited one ends without the page settling. */
const spent = (timeout: Timeout): string =>
  timeout.kind === 'limited' ? `${timeout.ms} ms` : 'as long as it took';

const waiting = (timeout: Timeout): string =>
  timeout.kind === 'limited'
    ? `waiting up to ${timeout.ms} ms for a stable screenshot`
    : 'waiting for a stable screenshot';

/**
 * Whether the screenshot differs from its baseline, as `.not.toMatchPerceptually` asks, searched
 * for as Playwright's `.not.toHaveScreenshot` does (see `captureDifferent`). It asks for a
 * difference, so it never writes a baseline it would then contradict, and without a baseline
 * there is no difference to find.
 * @internal
 */
export async function expectDifference(
  request: DifferenceRequest,
  wait?: Wait,
  now?: Clock,
): Promise<DifferenceResult> {
  const { source, store, comparator, tolerance } = request;
  const baselinePng = await store.readBaseline();
  if (baselinePng === null) {
    return { differs: false, message: `No baseline at ${store.location}.` };
  }
  const baseline = shotOf(baselinePng, store.location);
  const judge = judgeWith(comparator, tolerance);
  const found = await captureDifferent(source, judge, baseline, wait, now);
  const expected = 'Expected the screenshot to differ from its baseline, but';
  switch (found.kind) {
    case 'differs':
      return { differs: true, message: '' };
    case 'matches':
      return { differs: false, message: `${expected} after the page changed it matched again.` };
    case 'unchanged':
      return {
        differs: false,
        message: `${expected} every screenshot matched it for the whole timeout, ${spent(source.timeout)}.`,
      };
  }
}

/** Compares a stable screenshot with its baseline and applies the update mode's policy. */
export async function matchSnapshot(request: MatchRequest): Promise<MatchResult> {
  const { source, store, comparator, tolerance, mode } = request;
  validateTimeout(source.timeout);
  const log: string[] = [];
  const baselinePng = await store.readBaseline();

  // Without a baseline and without permission to write one, there is nothing to capture for.
  if (baselinePng === null && !decide('missing', mode).writeBaseline) {
    return {
      pass: false,
      message: `A baseline doesn't exist at ${store.location}.`,
      wroteBaseline: false,
      log,
    };
  }

  // Updating everything replaces the baseline whatever it holds, even an unreadable file. A
  // baseline that is read is decoded only if a screenshot isn't byte for byte the same.
  const stored: Baseline =
    baselinePng === null
      ? { kind: 'absent' }
      : mode === 'all'
        ? { kind: 'unread' }
        : { kind: 'read', baseline: shotOf(baselinePng, store.location) };
  const judge = judgeWith(comparator, tolerance);
  log.push(waiting(source.timeout));
  const capture = await captureStable(
    source,
    judge,
    stored.kind === 'read' ? stored.baseline : null,
  );
  log.push(
    `${capture.kind} after ${capture.attempts} screenshot${capture.attempts === 1 ? '' : 's'}`,
  );

  const outcome = classify(capture, stored, judge);
  const decision = decide(outcome.situation, mode);

  if (decision.writeBaseline) {
    await store.writeBaseline(capture.shot.png);
    log.push(`wrote ${store.location}`);
  }

  // A failure's diff image and its message come from one full comparison: painting the diff
  // compares every pixel anyway, so the comparison of a pair is kept for its message.
  const pair = diffPair(outcome);
  let diffed: { readonly pair: Pair; readonly comparison: DiffedComparison } | null = null;
  const compare = (compared: Pair): DiffedComparison => {
    if (diffed?.pair !== compared) {
      diffed = { pair: compared, comparison: comparator.diff(compared.expected, compared.actual) };
    }
    return diffed.comparison;
  };
  const images: Record<Artifact, () => Buffer | null> = {
    expected: () => (decision.writeBaseline ? capture.shot.png : baselinePng),
    actual: () => capture.shot.png,
    diff: () => (pair === null ? null : encodePng(compare(pair).diff)),
  };
  for (const artifact of decision.record) {
    const png = images[artifact]();
    if (png) await store.record(artifact, png);
  }

  const message =
    decision.pass && decision.writeBaseline
      ? `Updated ${store.location}.`
      : describe(outcome, capture.shot, request, compare);
  return { pass: decision.pass, message, wroteBaseline: decision.writeBaseline, log };
}
