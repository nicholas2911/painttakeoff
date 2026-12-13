/* Dimension-string scale check vs true page scale (see dim-check.ts). */
import { runTs } from '../ts-run.mjs';

await runTs('bench/dim-check.ts');
