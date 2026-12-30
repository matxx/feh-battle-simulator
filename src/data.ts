import {
  compileSkill,
  compileStatus,
  compileVein,
  movementKeyword,
  type CompiledSkill,
  type CompiledVein,
} from './compile.js'
import { DUO_SKILLS } from './duo-skills.js'
import { grow } from './growth.js'
import { supportedBody, unsupported } from './supported.js'
import {
  SLOTS,
  STATS,
  type Element,
  type KitName,
  type MoveType,
  type SkillSet,
  type Slot,
  type Stats,
} from './types.js'

/** Files of feh-data, only the fields used here. */
export interface RawUnit {
  id: string
  full_name: string
  abbreviated_name?: string
  move_type: MoveType
  weapon_type: string
  /** Indexes of the game files, or names in older data. */
  games?: (number | string)[]
  book?: number
  max_df?: number
  version?: string
  element?: string
  has_respl?: boolean
  is_legendary?: boolean
  is_mythic?: boolean
  is_chosen?: boolean
  is_aided?: boolean
  is_vista?: boolean
  is_emblem?: boolean
  is_harmonized?: boolean
}
export interface RawEnemies {
  units: Pick<RawUnit, 'id' | 'full_name' | 'move_type' | 'weapon_type'>[]
  skills: RawSkill[]
}
export type RawUnitStats = { id: string } & Record<string, unknown>
export interface RawSkill {
  id: string
  base_id?: string
  name: string
  category: string
  is_prf?: boolean
  sp?: number
  tier?: number
  cd?: number
  might?: number
  range?: number
  refine_kind?: string
  /** Of the enemies: what a refine gives, which its description does not tell. */
  stats?: Partial<Stats>
  downgrade_ids?: string[]
}
export interface RawSkillUnit {
  unit_id: string
  skill_id: string
}
/** `skill-effects.json` of feh-data-builder. A skill without any effect has an empty `body`. */
export interface RawSkillEffects {
  id: string
  effects: { body: unknown[]; glossary?: Record<string, unknown[]> }
}

/** `skill-effects.min.json`: the same, each part written once. */
export interface CompactSkillEffects {
  definitions: [string, unknown[]][]
  /** `glossary`: indexes in `definitions`. */
  effects: { body: unknown[]; glossary?: number[] }[]
  /** Indexes in `effects`. */
  skills: Record<string, number>
}

export function expandSkillEffects({
  definitions,
  effects,
  skills,
}: CompactSkillEffects): RawSkillEffects[] {
  const expanded = effects.map(({ body, glossary = [] }) => ({
    body,
    glossary: Object.fromEntries(glossary.map((i) => definitions[i]!)),
  }))
  return Object.entries(skills).map(([id, i]) => ({
    id,
    effects: expanded[i]!,
  }))
}

export interface RawData {
  units: RawUnit[]
  unitsStats: RawUnitStats[]
  skills: RawSkill[]
  skillsUnits: RawSkillUnit[]
  skillEffects: RawSkillEffects[]
  /** `enemies.json`: what the maps of the game have and no hero has. */
  enemies?: RawEnemies
}

export interface Hero {
  id: string
  name: string
  moveType: MoveType
  color: string
  /** `Sword`, `Tome`, `Breath`... */
  weapon: string
  /** The games the hero comes from: indexes of the game files, or names in older data. */
  games: (number | string)[]
  /** The same, with one name for a game and its remakes: what the skills call titles. */
  titles: (number | string)[]
  /** Neutral, 5★, level 40, without skills. */
  stats: Stats
  /** Neutral, 5★, level 1, without skills. */
  level1: Stats
  /** In percent. */
  growthRates: Stats
  /** Which levels raise each stat; unknown in the older files of feh-data. */
  baseVector?: number
  maxDragonflowers: number
  hasResplendent: boolean
  /** Of the heroes which have an element, and cannot receive a blessing. */
  kind?: 'legendary' | 'mythic' | 'chosen'
  element?: Element
  /** A Mythic Hero which calls a reinforcement in Aether Raids: from version 9.0.0. */
  callsReinforcements?: boolean
  /** They have the stats of an Aide's Essence, or of a Vignette, without using one. */
  isAided: boolean
  isVista: boolean
  maxVignettes: number
  /** Of an Emblem Hero: the skill it gives to the hero it is engaged with. */
  emblemSkill?: string
  /** Its Duo or Harmonized Skill, which the player triggers. */
  duoSkill?: string
  /** Not a hero: a unit of the maps, without stats of its own. Its setup needs `baseStats`. */
  isEnemy?: boolean
}

export interface Database {
  heroes: ReadonlyMap<string, Hero>
  skills: ReadonlyMap<string, RawSkill>
  hero(id: string): Hero
  skill(id: string): CompiledSkill
  /** A status effect, from its definition in the descriptions; null when no skill defines it. */
  status(name: string): CompiledSkill | null
  /** What a Divine Vein does: `Stone`, `Flame`... */
  vein(name: string): CompiledVein | null
  kit(heroId: string, kit: KitName): SkillSet
  /** Heroes with, for each word of the query, a word of their name starting with it. */
  search(query: string): Hero[]
}

/** The files are not published together: feh-data may have a skill before its effects. */
const UNPUBLISHED = {
  body: [[unsupported('the effects of this skill are not published yet')]],
}

const supportedBodies = new WeakMap<unknown[], unknown[]>()
function supportedOnce(body: unknown[]): unknown[] {
  const result = supportedBodies.get(body) ?? supportedBody(body)
  supportedBodies.set(body, result)
  return result
}

function supportedEffects({
  body,
  glossary = {},
}: RawSkillEffects['effects']): RawSkillEffects['effects'] {
  return {
    body: supportedOnce(body),
    glossary: Object.fromEntries(
      Object.entries(glossary).map(([name, definition]) => [
        name,
        supportedOnce(definition),
      ]),
    ),
  }
}

export class UnknownIdError extends Error {}

export function createDatabase(raw: RawData): Database {
  const statsById = new Map(raw.unitsStats.map((s) => [s.id, s]))
  const heroes = new Map<string, Hero>()
  const { enemies = { units: [], skills: [] } } = raw
  // those of the heroes have more fields
  const skills = new Map(
    [...enemies.skills, ...raw.skills].map((s) => [s.id, s]),
  )
  // skills with the same description may share the same object
  const distinct = new Map(
    [...new Set(raw.skillEffects.map((entry) => entry.effects))].map(
      (entry) => [entry, supportedEffects(entry)],
    ),
  )
  const effects = new Map(
    raw.skillEffects.map(({ id, effects }) => [
      id,
      { id, effects: distinct.get(effects)! },
    ]),
  )
  // they are not in feh-data: no hero can equip them
  const duoSkills = new Map<string, RawSkill>()
  const emblemSkills = new Map<string, RawSkill>()
  const latest = Math.max(...raw.units.map(versionOf))
  for (const unit of raw.units) {
    const stats = statsById.get(unit.id)
    if (!stats) continue
    const read = (prefix: string) =>
      Object.fromEntries(
        STATS.map((stat) => [stat, Number(stats[`${prefix}_${stat}`])]),
      ) as Stats
    const kind = unit.is_legendary
      ? 'legendary'
      : unit.is_mythic
        ? 'mythic'
        : unit.is_chosen
          ? 'chosen'
          : undefined
    const base = {
      level1: read('level1'),
      growthRates: read('growth_rate'),
      ...(typeof stats.bv_id === 'number' && { baseVector: stats.bv_id }),
    }
    const emblemSkill = unit.id.replace(/^PID_/, 'SID_')
    if (unit.is_emblem && effects.has(emblemSkill))
      emblemSkills.set(emblemSkill, {
        id: emblemSkill,
        name: `Engage: ${unit.full_name}`,
        category: 'emblem',
      })
    const duoSkill = DUO_SKILLS[unit.id]
    if (duoSkill)
      duoSkills.set(duoSkill, {
        id: duoSkill,
        name: unit.is_harmonized ? 'Harmonized Skill' : 'Duo Skill',
        category: 'duo',
      })
    const [color = '', weapon = ''] = unit.weapon_type.split(' ')
    heroes.set(unit.id, {
      id: unit.id,
      name: unit.full_name,
      moveType: unit.move_type,
      color,
      weapon,
      games: unit.games ?? [],
      titles: titlesOf(unit),
      stats: grow(base),
      ...base,
      maxDragonflowers: unit.max_df ?? 0,
      hasResplendent: unit.has_respl ?? false,
      ...(kind && { kind, element: unit.element as Element }),
      ...(kind === 'mythic' &&
        versionOf(unit) >= 900 && { callsReinforcements: true }),
      ...(emblemSkills.has(emblemSkill) && { emblemSkill }),
      ...(duoSkill && { duoSkill }),
      isAided: unit.is_aided ?? false,
      isVista: unit.is_vista ?? false,
      // a second one two versions later
      maxVignettes:
        (versionOf(unit) + 200 <= latest ? 2 : 1) - (unit.is_vista ? 1 : 0),
    })
  }

  const none: Stats = { hp: 0, atk: 0, spd: 0, def: 0, res: 0 }
  for (const unit of enemies.units) {
    if (heroes.has(unit.id)) continue
    const [color = '', weapon = ''] = unit.weapon_type.split(' ')
    heroes.set(unit.id, {
      id: unit.id,
      name: unit.full_name,
      moveType: unit.move_type,
      color,
      weapon,
      games: [],
      titles: [],
      stats: none,
      level1: none,
      growthRates: none,
      maxDragonflowers: 0,
      hasResplendent: false,
      isAided: false,
      isVista: false,
      maxVignettes: 0,
      isEnemy: true,
    })
  }

  const owned = new Map<string, RawSkill[]>()
  for (const { unit_id, skill_id } of raw.skillsUnits) {
    const skill = skills.get(skill_id)
    if (!skill) continue
    const list = owned.get(unit_id)
    if (list) list.push(skill)
    else owned.set(unit_id, [skill])
  }
  const refines = new Map<string, RawSkill>()
  for (const skill of raw.skills) {
    if (!skill.base_id || !skill.refine_kind) continue
    // `skill1` is the refine with an effect; `skill2` a second choice of a few weapons
    if (skill.refine_kind === 'skill1') refines.set(skill.base_id, skill)
  }
  const compiled = new Map<string, CompiledSkill>()

  function hero(id: string): Hero {
    const found = heroes.get(id)
    if (!found) throw new UnknownIdError(`unknown hero: ${id}`)
    return found
  }

  function skill(id: string): CompiledSkill {
    let result = compiled.get(id)
    if (!result) {
      const rawSkill =
        skills.get(id) ?? emblemSkills.get(id) ?? duoSkills.get(id)
      if (!rawSkill) throw new UnknownIdError(`unknown skill: ${id}`)
      // a Sacred Seal has the effects of the passive with the same name
      const entry = effects.get(id) ?? effects.get(id.replace(/^SSID_/, 'SID_'))
      result = compileSkill(rawSkill, entry ?? { id, effects: UNPUBLISHED })
      compiled.set(id, result)
    }
    return result
  }

  const definitions = new Map<string, Map<string, unknown[]>>()
  for (const effects of distinct.values()) {
    for (const [name, body] of Object.entries(effects.glossary ?? {})) {
      const known = definitions.get(name) ?? new Map<string, unknown[]>()
      known.set(JSON.stringify(body), body)
      definitions.set(name, known)
    }
  }
  // `grants "foe cannot make a follow-up attack" to unit`: the text is the name of the status
  const quoted = (node: unknown): void => {
    if (typeof node !== 'object' || node === null) return
    const { effect, body } = node as { effect?: unknown; body?: unknown[] }
    if (typeof effect === 'string' && body)
      definitions.set(effect, new Map([[JSON.stringify(body), body]]))
    Object.values(node).forEach(quoted)
  }
  distinct.forEach(quoted)
  const statuses = new Map<string, CompiledSkill | null>()

  /** The same status is worded in several ways: keep the wording understood best. */
  function best<T extends CompiledSkill>(wordings: T[]): T | null {
    const missing = (s: T) => s.ignored.filter((i) => i.kind !== 'map').length
    return wordings.sort((a, b) => missing(a) - missing(b))[0] ?? null
  }

  function status(name: string): CompiledSkill | null {
    let result = statuses.get(name)
    if (result === undefined) {
      // the statuses about movement are known without a definition
      const bodies =
        definitions.get(name)?.values() ?? (movementKeyword(name) ? [[]] : [])
      result = best([...bodies].map((body) => compileStatus(name, body)))
      statuses.set(name, result)
    }
    return result
  }

  const veins = new Map<string, CompiledVein | null>()
  function vein(name: string): CompiledVein | null {
    let result = veins.get(name)
    if (result === undefined) {
      const bodies = definitions.get(`Divine Vein (${name})`)?.values() ?? []
      result = best([...bodies].map((body) => compileVein(name, body)))
      veins.set(name, result)
    }
    return result
  }

  /** The best skill of each slot, among those a hero learns. */
  function ownSkills(heroId: string): Map<Slot, RawSkill> {
    hero(heroId)
    const list = owned.get(heroId) ?? []
    const downgrades = new Set<string>()
    const visit = (s: RawSkill | undefined) => {
      for (const id of s?.downgrade_ids ?? []) {
        if (downgrades.has(id)) continue
        downgrades.add(id)
        visit(skills.get(id))
      }
    }
    list.forEach(visit)
    const best = new Map<Slot, RawSkill>()
    for (const s of list) {
      if (downgrades.has(s.id) || !isSlot(s.category)) continue
      const current = best.get(s.category)
      if (!current || rank(s) > rank(current)) best.set(s.category, s)
    }
    return best
  }

  function kit(heroId: string, name: KitName): SkillSet {
    const result: SkillSet = {}
    for (const [slot, s] of ownSkills(heroId)) {
      if (name === 'base') {
        result[slot] = s.id
        continue
      }
      if (!s.is_prf || (name === 'weapon' && slot !== 'weapon')) continue
      result[slot] = (slot === 'weapon' && refines.get(s.id)?.id) || s.id
    }
    return result
  }

  function search(query: string): Hero[] {
    const words = normalize(query).split(' ').filter(Boolean)
    return [...heroes.values()].filter((h) => {
      if (h.isEnemy) return false
      const name = ` ${normalize(h.name)}`
      return words.every((word) => name.includes(` ${word}`))
    })
  }

  return { heroes, skills, hero, skill, status, vein, kit, search }
}

/** Only for the names: the game files have one index for a game and its remakes. */
const REMAKES: Record<string, string> = {
  'Fire Emblem: New Mystery of the Emblem':
    'Fire Emblem: Mystery of the Emblem',
  'Fire Emblem: Shadow Dragon and the Blade of Light':
    'Fire Emblem: Mystery of the Emblem',
  'Fire Emblem Warriors: Three Hopes': 'Fire Emblem: Three Houses',
}

function titlesOf({ games = [] }: RawUnit): (number | string)[] {
  return [...new Set(games.map((game) => REMAKES[game] ?? game))]
}

/** `10.9` is before `10.11`. */
function versionOf({ version = '0.0' }: RawUnit): number {
  const [major = 0, minor = 0] = version.split('.').map(Number)
  return major * 100 + minor
}

function rank(skill: RawSkill): number {
  return (skill.is_prf ? 1e6 : 0) + (skill.sp ?? 0) * 100 + (skill.tier ?? 0)
}

function isSlot(category: string): category is Slot {
  return (SLOTS as readonly string[]).includes(category)
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}
