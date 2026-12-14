export interface Module {
  readonly name: string;
  readonly role: string;
  /** Its place in tools/modules.json's list of layers, from 0. */
  readonly layer: number;
  /** Whether it is a folder in src/, rather than a file. */
  readonly folder: boolean;
  /** The file other modules import it through, from the repository's root. */
  readonly surface: string;
}

export const modules: readonly Module[];
