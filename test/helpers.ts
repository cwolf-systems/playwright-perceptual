import type { Artifact, SnapshotStore } from '../src/snapshot/ports.js';
import type { RgbaImage } from '../src/image/types.js';
import type { Timeout } from '../src/snapshot/types.js';

export type Rgba = readonly [number, number, number, number];

/** A timeout of `ms` milliseconds. */
export const limited = (ms: number): Timeout => ({ kind: 'limited', ms });

/** A screenshot's timeout in milliseconds, Infinity for none, to compare in tests. */
export const msOf = (timeout: Timeout): number =>
  timeout.kind === 'limited' ? timeout.ms : Number.POSITIVE_INFINITY;

export function solid(width: number, height: number, rgba: Rgba): RgbaImage {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set(rgba, i * 4);
  return { data, width, height };
}

export function setPixel(image: RgbaImage, x: number, y: number, rgba: Rgba): void {
  image.data.set(rgba, (y * image.width + x) * 4);
}

export function pixelAt(image: RgbaImage, x: number, y: number): number[] {
  const i = (y * image.width + x) * 4;
  return Array.from(image.data.slice(i, i + 4));
}

/** A snapshot store held in memory, recording what a match did. */
export class MemoryStore implements SnapshotStore {
  readonly location = 'memory://baseline.png';
  readonly recorded: Artifact[] = [];

  constructor(public baseline: Buffer | null = null) {}

  readBaseline(): Promise<Buffer | null> {
    return Promise.resolve(this.baseline);
  }

  writeBaseline(png: Buffer): Promise<void> {
    this.baseline = png;
    return Promise.resolve();
  }

  record(artifact: Artifact): Promise<void> {
    this.recorded.push(artifact);
    return Promise.resolve();
  }
}
