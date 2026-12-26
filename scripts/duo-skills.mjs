/**
 * Write `src/duo-skills.ts`, from the game files: run it when a Duo or a Harmonized Hero is released.
 * FEH_ASSETS_JSON: the checkout of feh-assets-json, by default next to this repo.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const assets =
  process.env.FEH_ASSETS_JSON ?? join(root, '..', 'feh-assets-json')
const folder = join(assets, 'files/assets/Common/SRPG/Person')
const DUO = 2
const HARMONIZED = 3

const skills = []
for (const file of readdirSync(folder)) {
  for (const person of JSON.parse(readFileSync(join(folder, file), 'utf8'))) {
    const { kind, duo_skill_id } = person?.legendary ?? {}
    if (kind === DUO || kind === HARMONIZED)
      skills.push([person.id_tag, duo_skill_id])
  }
}

const lines = skills
  .sort(([a], [b]) => (a < b ? -1 : 1))
  .map(([hero, skill]) => `  ${hero}: '${skill}',\n`)
writeFileSync(
  join(root, 'src/duo-skills.ts'),
  `/** Made by scripts/duo-skills.mjs, do not edit. */

/** The Duo or Harmonized Skill of each hero which has one. */
export const DUO_SKILLS: Record<string, string> = {
${lines.join('')}}
`,
)
