/** Amounts as formulas, and the effects which came with them. */
import { describe, expect, it } from 'vitest'
import type { UnitSetup } from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

const sword = skill('f sword', { category: 'weapon', might: 10, range: 1 })
const brave = skill('f brave', { category: 'weapon', might: 10, range: 1 }, [
  {
    if: { type: 'initiates', who: 'unit' },
    effects: [{ type: 'attacks_twice', who: 'unit' }],
  },
])
let count = 0
const combat = (clause: object, notes = {}) =>
  skill(`f${count++}`, { category: 'passiveb' }, [
    { scope: 'combat', ...clause, ...notes },
  ])

/** `a` attacks `d`; both have 40/30/20/20. */
function preview(passiveb?: string, weapon = sword, spd = 30, foe = {}) {
  const { engine } = engineWith()
  const stats = { hp: 90, atk: 40, spd: 30, def: 20, res: 20 }
  const player: UnitSetup = {
    id: 'a',
    heroId: 'red',
    skills: { weapon, passiveb },
    stats: { ...stats, spd },
    position: { x: 0, y: 0 },
  }
  const { state } = engine.createBattle({
    player: [player],
    enemy: [
      {
        id: 'd',
        heroId: 'red',
        skills: { weapon: sword, ...foe },
        stats,
        position: { x: 0, y: 1 },
      },
    ],
  })
  return engine.preview(state, { type: 'attack', unit: 'a', target: 'd' })
}
const hits = (...args: Parameters<typeof preview>) =>
  preview(...args).sequence.map((s) => `${s.by}${s.damage}`)

describe('follow-up threshold', () => {
  const threshold = (more: object) =>
    combat({ effects: [{ type: 'follow_up_threshold', ...more }] })
  it('makes follow-ups easier for the unit, harder for the foe', () => {
    expect(hits(undefined, sword, 34)).toHaveLength(2)
    const easier = threshold({ who: 'unit', value: 3, negative: true })
    expect(hits(easier, sword, 32)).toHaveLength(3)
    const harder = threshold({ who: 'foe', value: 10 })
    expect(hits(harder, sword, 20)).toHaveLength(2)
  })
})

describe('Potent Follow', () => {
  const potent = combat({
    if: { type: 'potent_check', spd: 25 },
    effects: [{ type: 'potent_follow', percent: 40 }],
  })
  it('strikes once more, for a percentage of the damage', () => {
    expect(hits(potent)).toEqual(['a20', 'd20', 'a8'])
    expect(preview(potent).attacker).toMatchObject({ strikes: 1, potent: 40 })
  })
  it('comes after the normal follow-up', () => {
    expect(hits(potent, sword, 35)).toEqual(['a20', 'd20', 'a20', 'a8'])
  })
  it('is not doubled when the unit attacks twice', () => {
    expect(hits(potent, brave)).toEqual(['a20', 'a20', 'd20', 'a8'])
  })
  it('needs enough Spd', () => {
    expect(hits(potent, sword, 5)).not.toContain('a8')
  })
})

describe('damage reductions counted in attacks', () => {
  it('reduces the next attack only, and only when it has a limit', () => {
    const next = (more: object) =>
      combat({
        effects: [
          { type: 'damage_reduction', percent: 50, strikes: 'next', ...more },
        ],
      })
    const once = preview(undefined, sword, 40, {
      passiveb: next({ uses: 1, uses_per: 'combat' }),
    })
    expect(
      once.sequence.filter((s) => s.by === 'a').map((s) => s.damage),
    ).toEqual([10, 20])
    const free = preview(undefined, sword, 40, { passiveb: next({}) })
    expect(free.sequence[0]!.damage).toBe(20)
    expect(free.ignored).toHaveLength(1)
  })
})

describe('damage reflected by the next attack', () => {
  const guard = (strikes: string) =>
    combat({
      effects: [
        { type: 'damage_reduction', value: 7, strikes: 'first' },
        { type: 'reflect_damage', strikes },
      ],
    })
  it('deals what was reduced, once', () => {
    // the counterattack of d deals 20 + 7
    const f = preview(undefined, sword, 40, { passiveb: guard('first') })
    expect(f.sequence.map((s) => `${s.by}${s.damage}`)).toEqual([
      'a13',
      'd27',
      'a20',
    ])
    expect(hits(guard('all'), sword, 40)).toEqual(['a20', 'd13', 'a27'])
  })
  it('adds up over the skills', () => {
    const second = skill('f reflect 2', { category: 'passivea' }, [
      {
        scope: 'combat',
        effects: [{ type: 'reflect_damage', strikes: 'first' }],
      },
    ])
    const d = { passivea: second, passiveb: guard('first') }
    const f = preview(undefined, sword, 40, d)
    // the counterattack of d deals 20 + 7 + 7
    expect(f.sequence.map(({ damage }) => damage)).toEqual([13, 34, 20])
  })
  it('counts all the damage but 1 when the unit survives', () => {
    const miracle = combat({
      if: { type: 'would_die', who: 'unit' },
      uses: 1,
      uses_per: 'combat',
      effects: [{ type: 'survive' }],
    })
    const reflect = skill('f reflect', { category: 'passivea' }, [
      {
        scope: 'combat',
        effects: [{ type: 'reflect_damage', strikes: 'all' }],
      },
    ])
    const { engine } = engineWith()
    const stats = { hp: 40, atk: 90, spd: 30, def: 20, res: 20 }
    const unit = (id: string, y: number, skills: object) => ({
      id,
      heroId: 'red',
      stats,
      skills: { weapon: sword, ...skills },
      position: { x: 0, y },
    })
    const { state } = engine.createBattle({
      player: [unit('a', 0, {})],
      enemy: [unit('d', 1, { passivea: reflect, passiveb: miracle })],
    })
    const f = engine.preview(state, { type: 'attack', unit: 'a', target: 'd' })
    // 70, shown as the 39 HP lost; then 70 + 69
    expect(f.sequence.map((s) => s.damage)).toEqual([39, 139])
  })
})

describe('weapon triangle boosts', () => {
  const adept = (id: string, category: string) =>
    skill(id, { category }, [
      {
        if: { type: 'triangle_advantage', who: 'unit' },
        effects: [{ type: 'stat_percent', stats: ['atk'], percent: 20 }],
      },
      {
        if: { type: 'triangle_disadvantage', who: 'unit' },
        effects: [{ type: 'stat_percent', stats: ['atk'], percent: -20 }],
      },
    ])
  it('adds to the advantage and the disadvantage, without stacking', () => {
    const skills = {
      weapon: sword,
      passivea: adept('f adept', 'passivea'),
      passiveb: adept('f gem', 'passiveb'),
    }
    const damage = (foe: string) => {
      const { engine } = engineWith()
      const stats = { hp: 99, atk: 50, spd: 30, def: 10, res: 10 }
      const { state } = engine.createBattle({
        player: [
          { id: 'a', heroId: 'red', skills, stats, position: { x: 0, y: 0 } },
        ],
        enemy: [
          {
            id: 'd',
            heroId: foe,
            skills: { weapon: sword },
            stats,
            position: { x: 0, y: 1 },
          },
        ],
      })
      return engine.preview(state, { type: 'attack', unit: 'a', target: 'd' })
        .attacker.damage
    }
    expect(damage('green')).toBe(60)
    expect(damage('blue')).toBe(20)
    expect(damage('red')).toBe(40)
  })
})

describe('Great Talent', () => {
  it('raises the stats until its limit, turn after turn', () => {
    const talent = skill('f talent', { category: 'passivec' }, [
      {
        timing: 'start_of_turn',
        effects: [
          {
            type: 'great_talent',
            stats: ['atk'],
            value: 3,
            max: 5,
            max_allies: 2,
            target: { who: 'allies', include: 'unit', within: 2 },
          },
        ],
      },
    ])
    const { engine } = engineWith()
    const stats = { hp: 40, atk: 40, spd: 30, def: 20, res: 20 }
    const unit = (id: string, y: number, passivec?: string) => ({
      id,
      heroId: 'red',
      stats,
      skills: { weapon: sword, passivec },
      position: { x: 0, y },
    })
    const first = engine.createBattle({
      player: [unit('a', 0, talent), unit('b', 1)],
      enemy: [unit('d', 7)],
    })
    const atk = (state: typeof first.state) =>
      state.units.slice(0, 2).map((u) => u.stats.atk)
    expect(atk(first.state)).toEqual([43, 42])
    expect(first.events).toContainEqual(
      expect.objectContaining({ kind: 'great_talent', stats: { atk: 3 } }),
    )
    let { state } = first
    for (let i = 0; i < 4; i++)
      state = engine.apply(state, { type: 'end_phase' }).state
    expect(atk(state)).toEqual([45, 42])
    expect(state.units[0]!.greatTalent.atk).toBe(5)
  })
})

it('disables the skills of the foes outside the combat', () => {
  const aura = skill('f aura', { category: 'passivec' }, [
    {
      for: { who: 'allies', within: 2 },
      scope: 'combat',
      effects: [{ type: 'damage', value: 9 }],
    },
  ])
  const silence = combat({
    effects: [{ type: 'disable_foe_skills_outside_combat' }],
  })
  const { engine } = engineWith()
  const stats = { hp: 90, atk: 40, spd: 30, def: 20, res: 20 }
  const taken = (passiveb?: string) => {
    const { state } = engine.createBattle({
      player: [
        {
          id: 'a',
          heroId: 'red',
          stats,
          skills: { weapon: sword, passiveb },
          position: { x: 0, y: 0 },
        },
      ],
      enemy: ['d', 'e'].map((id, i) => ({
        id,
        heroId: 'red',
        stats,
        skills: { weapon: sword, ...(i && { passivec: aura }) },
        position: { x: i, y: 1 },
      })),
    })
    return engine.preview(state, { type: 'attack', unit: 'a', target: 'd' })
      .sequence[1]!.damage
  }
  expect(taken()).toBe(29)
  expect(taken(silence)).toBe(20)
})
