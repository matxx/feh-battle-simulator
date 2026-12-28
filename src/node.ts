/** Read the data files from disk (CLI, server). A browser fetches them and calls `createDatabase`. */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  createDatabase,
  expandSkillEffects,
  type CompactSkillEffects,
  type Database,
  type RawData,
  type RawSkillEffects,
} from './data.js'

export interface DataPaths {
  /** The `data` folder of feh-data. */
  fehData: string
  /** `skill-effects.min.json` of feh-data-builder, or `skill-effects.json`. */
  skillEffects: string
}

/** `FEH_DATA` and `FEH_SKILL_EFFECTS` if set, else checkouts next to this repo. */
export function defaultPaths(): DataPaths {
  const root = join(import.meta.dirname, '..', '..')
  return {
    fehData: process.env.FEH_DATA ?? join(root, 'feh-data', 'data'),
    skillEffects:
      process.env.FEH_SKILL_EFFECTS ??
      join(root, 'feh-data-builder', 'out', 'skill-effects.min.json'),
  }
}

export function loadDatabase(paths: DataPaths = defaultPaths()): Database {
  const read = <K extends keyof RawData>(path: string): RawData[K] =>
    JSON.parse(readFileSync(path, 'utf8'))
  const effects = JSON.parse(readFileSync(paths.skillEffects, 'utf8')) as
    CompactSkillEffects | RawSkillEffects[]
  const file = (name: string) => join(paths.fehData, name)
  // both come from feh-data-builder
  const enemies = [
    join(dirname(paths.skillEffects), 'enemies.json'),
    file('enemies.json'),
  ].find(existsSync)
  return createDatabase({
    units: read<'units'>(file('units.json')),
    unitsStats: read<'unitsStats'>(file('units-stats.json')),
    skills: read<'skills'>(file('skills.json')),
    skillsUnits: read<'skillsUnits'>(file('skills_units.json')),
    skillEffects: Array.isArray(effects)
      ? effects
      : expandSkillEffects(effects),
    ...(enemies && { enemies: read<'enemies'>(enemies) }),
  })
}
