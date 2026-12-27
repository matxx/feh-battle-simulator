/**
 * Add what the export of feh-skill-effects contains to src/vocabulary.ts.
 *
 * Read the diff before the commit: each new line is something the engine executes from now on, so it has to handle it.
 * Lines are never removed here: remove those the engine no longer handles by hand.
 *
 * Usage: npm run vocabulary (path of skill-effects.min.json)
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { defaultPaths } from '../dist/node.js'
import { learn } from '../dist/supported.js'
import { VOCABULARY } from '../dist/vocabulary.js'

const path = process.argv[2] ?? defaultPaths().skillEffects
const { effects, definitions } = JSON.parse(readFileSync(path, 'utf8'))
const vocabulary = learn(VOCABULARY, [
  ...effects.map(({ body }) => body),
  ...definitions.map(([, body]) => body),
])
writeFileSync(
  new URL('../src/vocabulary.ts', import.meta.url),
  `/** Made by scripts/vocabulary.mjs: read there how to change it. */
import type { Vocabulary } from './supported.js'

export const VOCABULARY: Vocabulary = ${JSON.stringify(vocabulary, null, 2)}
`,
)
console.log(`${Object.keys(vocabulary).length} shapes`)
