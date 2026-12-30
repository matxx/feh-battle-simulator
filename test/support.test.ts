/** Ally Support, support partners in skills, and Engage; the sources are in docs/rules.md. */
import { describe, expect, it } from 'vitest'
import { buildError, partnerBoost } from '../src/boosts.js'
import type { Hero } from '../src/data.js'
import type { AllySupport, UnitSetup } from '../src/types.js'
import { engineWith, skill } from './fixtures.js'

const ENTWINED = 'entwined'
const given = { spd: 2, res: 2 }
const every = (n: number) => ({ atk: n, spd: n, def: n, res: n })

describe('the stats of Ally Support', () => {
  it('depend on the rank and the distance', () => {
    expect(partnerBoost('C', 1, [])).toEqual({ ...every(0), res: 2 })
    expect(partnerBoost('B', 2, [])).toEqual({ ...every(0), def: 1, res: 1 })
    expect(partnerBoost('A', 1, [])).toEqual({ ...every(2), atk: 0 })
    expect(partnerBoost('S', 2, [])).toEqual(every(1))
    expect(partnerBoost('S', 3, [])).toEqual(every(0))
    expect(partnerBoost('S+', 9, [])).toEqual(every(2))
  })

  it('come with those of an Entwined Hero, when there are some', () => {
    expect(partnerBoost('S+', 9, [given, undefined])).toEqual({
      ...every(2),
      spd: 4,
      res: 4,
    })
    expect(partnerBoost('A', 3, [given, undefined])).toEqual(every(0))
  })
})

skill('sword', { category: 'weapon', might: 10, range: 1 })
const near = skill('near', { category: 'passivea' }, [
  {
    if: { type: 'near_support', within: 2 },
    scope: 'combat',
    effects: [{ type: 'attacks_twice', who: 'unit' }],
  },
])
const swap = skill('swap', { category: 'passiveb' }, [
  {
    if: { type: 'initiates', who: 'unit' },
    scope: 'after_combat',
    effects: [{ type: 'swap_spaces', with: 'support_partner' }],
  },
])
const warp = skill('warp', { category: 'passiveb' }, [
  { effects: [{ type: 'warp', within: 1, of: 'support_partner' }] },
])
const chosen = skill('chosen', { category: 'passivec' }, [
  {
    timing: 'start_of_turn',
    scope: 'turn',
    effects: [
      {
        type: 'grant',
        items: [{ stats: ['atk'], value: 6, type: 'bonus' }],
        target: {
          who: 'partner_or_ally',
          otherwise: { highest: ['def'], at: 'start_of_battle' },
        },
      },
    ],
  },
])
const shield = skill('shield', { category: 'passivec' }, [
  {
    for: { who: 'partner_or_ally', otherwise: {}, within: 3 },
    if: { type: 'initiates', who: 'foe' },
    scope: 'combat',
    effects: [
      {
        type: 'damage_reduction',
        percent: 40,
        from: "foe's first attack",
        strikes: 'first',
      },
    ],
    uses: 1,
    uses_per: 'turn',
    as_special: true,
  },
])

const unit = (
  id: string,
  x: number,
  y: number,
  more: Partial<UnitSetup> = {},
): UnitSetup => ({
  id,
  heroId: 'red',
  skills: { weapon: 'sword' },
  position: { x, y },
  stats: { hp: 40, ...every(30) },
  ...more,
})
function battle(
  player: UnitSetup[],
  supports: AllySupport[] = [],
  enemy = [unit('foe', 0, 2)],
) {
  const { engine } = engineWith()
  return { engine, ...engine.createBattle({ player, enemy, supports }) }
}
const attack = { type: 'attack', unit: 'a', target: 'foe' } as const
const pair = (rank: AllySupport['rank'] = 'S'): AllySupport[] => [
  { units: ['a', 'b'], rank },
]

describe('partners in a battle', () => {
  it('gets the stats in combat only', () => {
    const { engine, state } = battle([unit('a', 0, 1), unit('b', 0, 0)], pair())
    const { attacker, defender } = engine.preview(state, attack)
    expect(attacker.visibleStats).toEqual(every(30))
    expect(attacker.combatStats).toEqual(every(32))
    expect(defender.combatStats).toEqual(every(30))
  })

  it('refuses what the game does not allow', () => {
    const units = [unit('a', 0, 1), unit('b', 0, 0), unit('c', 1, 0)]
    const error = (supports: AllySupport[]) => () => battle(units, supports)
    expect(error([...pair(), { units: ['a', 'c'], rank: 'S' }])).toThrow(
      'only one',
    )
    expect(error([{ units: ['a', 'foe'], rank: 'S' }])).toThrow('of a team')
    expect(error(pair('S+'))).toThrow('Bouquet')
    units[1]!.build = { bouquet: 'c' }
    expect(error(pair('S+'))).toThrow('not an Entwined Hero')
    units[1]!.build = { bouquet: ENTWINED }
    expect(error(pair('S+'))).not.toThrow()
    const { engine, state } = battle(units, pair('S+'))
    expect(engine.preview(state, attack).attacker.combatStats).toEqual({
      ...every(32),
      spd: 34,
      res: 34,
    })
  })

  it('knows the partner in the conditions of skills', () => {
    const skills = { weapon: 'sword', passivea: near }
    const units = [unit('a', 0, 1, { skills }), unit('b', 0, 0)]
    const strikes = (supports: AllySupport[]) => {
      const { engine, state } = battle(units, supports)
      return engine.preview(state, attack).sequence.filter((s) => s.by === 'a')
        .length
    }
    expect(strikes([])).toBe(1)
    expect(strikes(pair())).toBe(2)
  })

  it('swaps the partners after combat', () => {
    const skills = { weapon: 'sword', passiveb: swap }
    const units = [unit('a', 0, 1, { skills }), unit('b', 1, 1)]
    const { engine, state } = battle(units, pair())
    const after = engine.apply(state, attack).state.units
    expect(after[0]!.position).toEqual({ x: 1, y: 1 })
    expect(after[1]!.position).toEqual({ x: 0, y: 1 })
  })

  it('warps to the partner, not to the others', () => {
    const skills = { weapon: 'sword', passiveb: warp }
    const units = [
      unit('a', 0, 0, { skills }),
      unit('b', 5, 0),
      unit('c', 5, 7),
    ]
    const { engine, state } = battle(units, pair())
    const warps = engine
      .reach(state, 'a')
      .moves.filter((m) => m.warp)
      .map((m) => m.to)
    expect(warps).toEqual([
      { x: 4, y: 0 },
      { x: 5, y: 1 },
    ])
  })

  it('prefers the partner to the ally with the highest stat', () => {
    const skills = { weapon: 'sword', passivec: chosen }
    const units = [
      unit('a', 0, 0, { skills }),
      unit('b', 1, 0),
      unit('c', 2, 0, { stats: { def: 35 } }),
    ]
    const bonuses = (supports: AllySupport[]) =>
      battle(units, supports).state.units.map((u) => u.bonuses.atk)
    expect(bonuses(pair())).toEqual([0, 6, 0, 0])
    expect(bonuses([])).toEqual([0, 0, 6, 0])
  })

  it('protects the target ally once per turn', () => {
    const skills = { weapon: 'sword', passivec: shield }
    const units = [unit('a', 3, 1, { skills }), unit('b', 1, 1)]
    const foes = [unit('foe', 1, 2), unit('foe2', 0, 1)]
    foes.forEach((f) => (f.stats = { ...f.stats, atk: 50, spd: 10 }))
    const { engine, state } = battle(units, pair('C'), foes)
    const first = engine.apply(state, { type: 'end_phase' }).state
    const hit = { type: 'attack', unit: 'foe', target: 'b' } as const
    const next = { ...hit, unit: 'foe2' } as const
    // 50 - 30 = 20, reduced by 40%
    expect(engine.preview(first, hit).sequence[0]!.damage).toBe(12)
    expect(engine.preview(first, next).sequence[0]!.damage).toBe(12)
    const second = engine.apply(first, hit).state
    expect(engine.preview(second, next).sequence[0]!.damage).toBe(20)
  })
})

describe('Engage', () => {
  const { db } = engineWith()
  const emblem: Hero = {
    ...db.hero('blue'),
    id: 'emblem',
    emblemSkill: 'SID_emblem',
  }
  const heroes = new Map([...db.heroes, ['emblem', emblem]])
  const error = (id: string, engage: object) =>
    buildError(heroes.get(id)!, { engage } as object, heroes)

  it('needs an Emblem Hero, not the same one', () => {
    expect(error('red', { hero: 'emblem', merges: 10 })).toBeNull()
    expect(error('red', { hero: 'blue' })).toMatch('not an Emblem Hero')
    expect(error('emblem', { hero: 'emblem' })).toMatch('itself')
    expect(error('red', { hero: 'emblem', merges: 11 })).toMatch('merges')
  })
})
