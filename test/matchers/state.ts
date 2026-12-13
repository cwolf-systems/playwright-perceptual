import type { ExpectMatcherState } from '@playwright/test';

/** The part of Playwright's matcher state the matchers read. */
export function matcherState(isNot = false, timeout = 5_000): ExpectMatcherState {
  const matcherHint = (name: string, _received?: string, _expected?: string, options?: object) =>
    `${name}${(options as { isNot?: boolean } | undefined)?.isNot ? ' not' : ''}`;
  return { isNot, timeout, utils: { matcherHint } } as unknown as ExpectMatcherState;
}
