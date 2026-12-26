/**
 * Write `src/ally-boosts.ts` and `src/entwined-boosts.ts`, from the game files: run it when a Legendary, a Mythic or an
 * Entwined Hero is released.
 * FEH_ASSETS_JSON: the checkout of feh-assets-json, by default next to this repo.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const assets =
  process.env.FEH_ASSETS_JSON ?? join(root, '..', 'feh-assets-json')
const folder = join(assets, 'files/assets/Common/SRPG/Person')
const LEGENDARY_OR_MYTHIC = 1
const ENTWINED = 9
// feh-data has another id for this one
const OTHER_IDS = { PID_シャロン2味方: 'PID_シャロン22025味方' }
// by element: the Legendary ones come first
const AMOUNTS = [
  { hp: 3, atk: 2, spd: 3, def: 4, res: 4 },
  { hp: 5, atk: 3, spd: 4, def: 5, res: 5 },
]

const entwined = {}
const heroes = { hp: [], atk: [], spd: [], def: [], res: [] }
for (const file of readdirSync(folder)) {
  for (const person of JSON.parse(readFileSync(join(folder, file), 'utf8'))) {
    const { kind, element, bonus_effect } = person?.legendary ?? {}
    if (kind === ENTWINED) {
      const given = Object.entries(bonus_effect).filter(([, n]) => n > 0)
      if (
        given.length !== 2 ||
        given.some(([stat, n]) => stat === 'hp' || n !== 2)
      )
        throw new Error(`new kind of boost: ${person.id_tag}`)
      for (const id of [person.id_tag, OTHER_IDS[person.id_tag] ?? []].flat())
        entwined[id] = Object.fromEntries(given)
    }
    if (kind !== LEGENDARY_OR_MYTHIC) continue
    const amounts = AMOUNTS[element > 4 ? 1 : 0]
    const given = Object.entries(bonus_effect).filter(([, n]) => n > 0)
    const others = given.filter(([stat]) => stat !== 'hp')
    if (
      others.length > 1 ||
      given.length === others.length ||
      given.some(([stat, n]) => n !== amounts[stat])
    )
      throw new Error(
        `new kind of boost: ${person.id_tag} ${JSON.stringify(bonus_effect)}`,
      )
    heroes[others[0]?.[0] ?? 'hp'].push(person.id_tag)
  }
}

const list = Object.entries(heroes)
  .map(([stat, ids]) => {
    const lines = ids.sort().map((id) => `    '${id}',\n`)
    return `  ${stat}: [\n${lines.join('')}  ],\n`
  })
  .join('')
writeFileSync(
  join(root, 'src/ally-boosts.ts'),
  `/** Made by scripts/ally-boosts.mjs, do not edit. */
import type { Stat } from './types.js'

/** The Legendary and Mythic Heroes by the stat they give to blessed allies besides HP; \`hp\`: only HP. */
export const ALLY_BOOSTS: Record<Stat, string[]> = {
${list}}
`,
)

const lines = Object.entries(entwined)
  .sort(([a], [b]) => (a < b ? -1 : 1))
  .map(([id, stats]) => {
    const given = Object.entries(stats).map(([stat, n]) => `${stat}: ${n}`)
    return `  ${id}: { ${given.join(', ')} },\n`
  })
writeFileSync(
  join(root, 'src/entwined-boosts.ts'),
  `/** Made by scripts/ally-boosts.mjs, do not edit. */
import type { CombatStats } from './types.js'

/** What an Entwined Hero, or its Bouquet, adds to the Ally Support of both partners. */
export const ENTWINED_BOOSTS: Record<string, Partial<CombatStats>> = {
${lines.join('')}}
`,
)
