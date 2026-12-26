/**
 * Write `src/area-specials.ts`, from the game files: run it when an area-of-effect Special is released.
 * FEH_ASSETS_JSON: the checkout of feh-assets-json, by default next to this repo.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const assets =
  process.env.FEH_ASSETS_JSON ?? join(root, '..', 'feh-assets-json')
const folder = join(assets, 'files/assets/Common/SRPG/Skill')
const SPECIAL = 2
const AREA_OF_EFFECT = 12
const KNOWN_SHAPES = 9

const lines = readdirSync(folder)
  .flatMap((file) => JSON.parse(readFileSync(join(folder, file), 'utf8')))
  .filter(
    (skill) =>
      skill.category === SPECIAL &&
      skill.ability_id === AREA_OF_EFFECT &&
      !skill.enemy_only,
  )
  // the second parameter of the ability
  .map((skill) => [skill.id_tag, skill.skill_params.atk])
  .sort(([a], [b]) => (a < b ? -1 : 1))
  .map(([id, shape]) => {
    if (!(shape >= 1 && shape <= KNOWN_SHAPES))
      throw new Error(`new shape, to add in src/area.ts: ${id} ${shape}`)
    return `  ${id}: ${shape},\n`
  })
writeFileSync(
  join(root, 'src/area-specials.ts'),
  `/** Made by scripts/area-specials.mjs, do not edit. */

/** The number of the area each Special hits; see \`src/area.ts\`. */
export const AREA_SPECIALS: Record<string, number> = {
${lines.join('')}}
`,
)
