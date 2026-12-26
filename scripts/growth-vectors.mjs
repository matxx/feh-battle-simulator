/**
 * Write `src/growth-vectors.ts`, from the game files: run it if the game ever changes how stats grow.
 * FEH_ASSETS_JSON: the checkout of feh-assets-json, by default next to this repo.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const assets =
  process.env.FEH_ASSETS_JSON ?? join(root, '..', 'feh-assets-json')
const file = join(assets, 'files/assets/Common/SRPG/Grow.json')
const vectors = JSON.parse(readFileSync(file, 'utf8'))
if (vectors.length !== 40 || vectors.some((list) => list.length !== 64))
  throw new Error('new kind of growth vectors')
if (!vectors.flat().every(Number.isSafeInteger))
  throw new Error('growth vectors too big for a number')

writeFileSync(
  join(root, 'src/growth-vectors.ts'),
  `/** Made by scripts/growth-vectors.mjs, do not edit. */

/**
 * By points gained from level 1 to 40, then by vector: the n-th bit tells whether the stat increases when reaching the
 * level n.
 */
// prettier-ignore
export const GROWTH_VECTORS: readonly (readonly number[])[] = [
${vectors.map((list) => `  [${list.join(', ')}],\n`).join('')}]
`,
)
