import type { ExtractorConfig } from '@microsoft/api-extractor';

export interface Outcome {
  readonly outcome: 'ok' | 'changed' | 'problems' | 'crashed';
  readonly problems: readonly string[];
  readonly error?: string;
}

export const CONFIGS: Readonly<Record<'.' | './core', string>>;
export function prepare(configPath: string, projectFolder?: string): ExtractorConfig;
export function check(
  config: ExtractorConfig,
  options?: { readonly update?: boolean; readonly quiet?: boolean },
): Outcome;
export function advice(entry: string, report: string, outcome: Outcome): string;
