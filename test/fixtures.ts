import {
  createDatabase,
  createEngine,
  type Build,
  type SkillSet,
  type Stats,
} from '../src/index.js'
import type { RawSkill } from '../src/data.js'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Sentence = Record<string, any>

export const skillsRaw: RawSkill[] = []
const effectsRaw: any[] = []

/** Register a skill; its effects are written as feh-data-builder exports them. */
export function skill(
  id: string,
  raw: Partial<RawSkill>,
  body: Sentence[] = [],
  description = '',
  glossary: Record<string, Sentence[]> = {},
): string {
  skillsRaw.push({ id, name: id, category: 'passivea', ...raw })
  effectsRaw.push({ id, description, effects: { body: [body], glossary } })
  return id
}

/** Those of the games other than Fire Emblem Heroes: Radiant Dawn is 9, Awakening is 10. */
const GAMES: Record<string, number[]> = {
  PID_双界ワユ: [9, 10],
  awakening: [10],
}
const DUO_SKILLS: Record<string, string> = {
  PID_比翼ヘクトル: 'SID_比翼ヘクトル',
  PID_双界ワユ: 'SID_双界・刃',
}
const HEROES: [string, string, string][] = [
  ['PID_比翼ヘクトル', 'Red Sword', 'Armored'],
  ['PID_双界ワユ', 'Colorless Dagger', 'Cavalry'],
  ['awakening', 'Red Sword', 'Infantry'],
  ['red', 'Red Sword', 'Infantry'],
  ['green', 'Green Axe', 'Flying'],
  ['blue', 'Blue Lance', 'Armored'],
  ['mage', 'Red Tome', 'Infantry'],
  ['blue_mage', 'Blue Tome', 'Infantry'],
  ['healer', 'Colorless Staff', 'Infantry'],
  ['beast', 'Red Beast', 'Infantry'],
  ['dragon', 'Red Breath', 'Infantry'],
  ['archer', 'Colorless Bow', 'Infantry'],
  ['chosen_fire', 'Red Sword', 'Infantry'],
  ['chosen_wind', 'Blue Lance', 'Infantry'],
  ['legend_fire', 'Red Sword', 'Infantry'],
  ['legend_wind', 'Red Sword', 'Infantry'],
  ['mythic_fire', 'Red Sword', 'Infantry'],
  ['entwined', 'Blue Breath', 'Infantry'],
]

export function engineWith(owned: [string, string][] = []) {
  const db = createDatabase({
    units: HEROES.map(([id, weapon_type, move_type]) => ({
      id,
      full_name: id,
      weapon_type,
      move_type: move_type as any,
      max_df: 10,
      games: GAMES[id] ?? [0],
      ...(DUO_SKILLS[id] && { duo_skill_id: DUO_SKILLS[id] }),
      ...(id.startsWith('chosen') && { is_chosen: true }),
      ...(id.startsWith('legend') && { is_legendary: true }),
      ...(id.startsWith('mythic') && { is_mythic: true }),
      ...(id === 'entwined' && {
        is_entwined: true,
        ally_boost: { spd: 2, res: 2 },
      }),
      ...(id.endsWith('_fire') && { element: 'Fire' }),
      ...(id.endsWith('_wind') && { element: 'Wind' }),
    })),
    unitsStats: HEROES.map(([id]) => ({
      id,
      ...{ level1_hp: 18, level1_atk: 8, level1_spd: 8 },
      ...{ level1_def: 7, level1_res: 5 },
      ...{ growth_rate_hp: 50, growth_rate_atk: 50, growth_rate_spd: 50 },
      ...{ growth_rate_def: 30, growth_rate_res: 25 },
    })),
    skills: skillsRaw,
    skillsUnits: owned.map(([unit_id, skill_id]) => ({ unit_id, skill_id })),
    skillEffects: effectsRaw,
  })
  return { db, engine: createEngine(db) }
}

export interface Side {
  hero?: string
  skills?: SkillSet
  stats?: Partial<Stats>
  build?: Build
  hp?: number
  cooldown?: number
}

/** One fight, the two units alone on the map. */
export function duel(a: Side, d: Side, gap = 1) {
  const { engine } = engineWith()
  const unit = (side: Side, id: string, y: number) => ({
    id,
    heroId: side.hero ?? 'red',
    skills: side.skills ?? {},
    stats: side.stats,
    build: side.build,
    hp: side.hp,
    cooldown: side.cooldown,
    position: { x: 2, y },
  })
  const { state } = engine.createBattle({
    player: [unit(a, 'a', 0)],
    enemy: [unit(d, 'd', gap)],
  })
  const action = { type: 'attack', unit: 'a', target: 'd' } as const
  return { engine, state, action, forecast: engine.preview(state, action) }
}

/** "a10 d5*": who strikes, the damage, `*` for a Special. */
export const sequence = (f: ReturnType<typeof duel>['forecast']) =>
  f.sequence.map((s) => `${s.by}${s.damage}${s.special ? '*' : ''}`).join(' ')
