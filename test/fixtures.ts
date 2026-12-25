import {
  createDatabase,
  createEngine,
  type SkillSet,
  type Stats,
} from '../src/index.js'
import type { RawSkill } from '../src/data.js'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Sentence = Record<string, any>

export const skillsRaw: RawSkill[] = []
const effectsRaw: any[] = []

/** Register a skill; its effects are written as feh-skill-effects exports them. */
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

const HEROES: [string, string, string][] = [
  ['red', 'Red Sword', 'Infantry'],
  ['green', 'Green Axe', 'Flying'],
  ['blue', 'Blue Lance', 'Armored'],
  ['mage', 'Red Tome', 'Infantry'],
  ['healer', 'Colorless Staff', 'Infantry'],
]

export function engineWith(owned: [string, string][] = []) {
  const db = createDatabase({
    units: HEROES.map(([id, weapon_type, move_type]) => ({
      id,
      full_name: id,
      weapon_type,
      move_type: move_type as any,
    })),
    unitsStats: HEROES.map(([id]) => ({
      id,
      level40_hp: 40,
      level40_atk: 30,
      level40_spd: 30,
      level40_def: 20,
      level40_res: 15,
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
