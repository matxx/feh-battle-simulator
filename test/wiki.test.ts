/** The worked examples of https://feheroes.fandom.com/wiki/Damage_calculation, taken from real fights. */
import { describe, expect, it } from 'vitest'
import { duel, skill } from './fixtures.js'

const weapon = skill('wiki-weapon', { category: 'weapon', range: 1 })
const tome = skill('wiki-tome', { category: 'weapon', range: 2 })
const flat = { hp: 99, spd: 30 }
const effect = (id: string, category: string, effects: object[]) =>
  skill(id, { category }, [{ scope: 'combat', effects }])
const boost = (stats: string[], value: number) => ({
  type: 'grant',
  items: [{ stats, value, type: 'stat_change' }],
  target: { who: 'unit' },
})

describe('worked examples of the wiki', () => {
  it('triangle, effectiveness and Glimmer', () => {
    const glimmer = skill('glimmer', { category: 'special', cd: 2 }, [
      { effects: [{ type: 'special_damage_percent', percent: 50 }] },
    ])
    const sharena = effect('sharena', 'passivea', [
      { type: 'effective', against: ['flying'] },
      boost(['atk', 'def'], 3),
    ])
    const { forecast } = duel(
      {
        hero: 'red',
        skills: { weapon, special: glimmer, passivea: sharena },
        cooldown: 0,
        stats: { ...flat, atk: 58, def: 26 },
      },
      {
        hero: 'green',
        skills: { weapon },
        stats: { ...flat, hp: 200, atk: 49, def: 37 },
      },
    )
    expect(forecast.attacker.damage).toBe(72)
    expect(forecast.sequence.map((s) => s.damage)).toEqual([108, 11])
  })

  it('staff: halved after the fixed damage', () => {
    const exposure = effect('exposure', 'passivea', [
      { type: 'damage', value: 10 },
      boost(['atk'], 10),
    ])
    const { forecast } = duel(
      {
        hero: 'healer',
        skills: { weapon: tome, passivea: exposure },
        stats: { ...flat, atk: 48 },
      },
      { skills: { weapon }, stats: { ...flat, res: 25 } },
      2,
    )
    expect(forecast.sequence[0]!.damage).toBe(21)
  })

  it('fixed damage and fixed reduction', () => {
    const ono = effect('ono', 'passivea', [
      {
        type: 'damage',
        value: { formula: { percent: 20, term: { stat: 'def', of: 'unit' } } },
      },
      {
        type: 'damage_reduction',
        strikes: 'all',
        value: { formula: { percent: 20, term: { stat: 'def', of: 'unit' } } },
      },
    ])
    // the example gives 57 Def to compute the skill and 42 to resist: only the first is checked here
    const { forecast } = duel(
      {
        hero: 'green',
        skills: { weapon, passivea: ono },
        stats: { ...flat, atk: 53, def: 57 },
      },
      { hero: 'red', skills: { weapon }, stats: { ...flat, atk: 54, def: 30 } },
    )
    expect(forecast.sequence[0]!.damage).toBe(24)
    // 54 + 10 - 57 = 7, minus 11
    expect(forecast.defender.damage).toBe(7)
    expect(forecast.sequence[1]!.damage).toBe(0)
  })

  it('two percent reductions: multiplied, then rounded up once', () => {
    const reduce = (id: string, slot: string) =>
      effect(id, slot, [
        { type: 'damage_reduction', strikes: 'first', percent: 25 },
      ])
    const { forecast } = duel(
      {
        hero: 'green',
        skills: {
          weapon,
          passivea: effect('dragon', 'passivea', [
            { type: 'effective', against: ['infantry'] },
          ]),
        },
        stats: { ...flat, atk: 52 },
      },
      {
        hero: 'red',
        skills: {
          weapon,
          passivea: reduce('r1', 'passivea'),
          passiveb: reduce('r2', 'passiveb'),
        },
        stats: { ...flat, def: 48 },
      },
    )
    expect(forecast.attacker.damage).toBe(15)
    expect(forecast.sequence[0]!.damage).toBe(9)
  })

  // the wiki adds them up before rounding: the game does not, see `in-game-rounding.test.ts`
  it('rounds each fixed damage before adding them', () => {
    const quarter = (id: string, slot: string) =>
      effect(id, slot, [
        {
          type: 'damage',
          value: {
            formula: { percent: 25, term: { stat: 'spd', of: 'unit' } },
          },
        },
      ])
    const { forecast } = duel(
      {
        skills: {
          weapon,
          passivea: quarter('q1', 'passivea'),
          passiveb: quarter('q2', 'passiveb'),
        },
        stats: { hp: 99, atk: 40, spd: 30 },
      },
      { skills: { weapon }, stats: { ...flat, def: 20 } },
    )
    // 7 + 7, not 7.5 + 7.5 = 15
    expect(forecast.attacker.damage).toBe(34)
  })
})

describe('rules of Skill interaction', () => {
  const survive = (id: string, slot: string, cd?: number) =>
    skill(id, { category: slot, cd }, [
      {
        if: { type: 'would_die', who: 'unit' },
        effects: [{ type: 'survive' }],
      },
    ])
  it('keeps Miracle ready when another skill saves the unit', () => {
    const { forecast } = duel(
      { skills: { weapon }, stats: { ...flat, atk: 90 } },
      {
        skills: {
          weapon,
          special: survive('wiki-miracle', 'special', 5),
          passiveb: survive('tyrfing', 'passiveb'),
        },
        cooldown: 0,
        stats: { hp: 40, spd: 30 },
      },
    )
    expect(forecast.defender).toMatchObject({ hpAfter: 1, cooldownAfter: 0 })
  })

  it('does not count neutralized bonuses, and reads the stats before combat for boosts', () => {
    const cleaner = effect('cleaner', 'passivea', [
      {
        type: 'grant',
        items: [
          {
            stats: ['atk'],
            value: { formula: { total: 'bonus', of: ['foe'] } },
            type: 'stat_change',
          },
        ],
        target: { who: 'unit' },
      },
    ])
    const dull = effect('dull', 'passiveb', [
      { type: 'neutralize', what: 'bonuses', who: 'foe' },
    ])
    const fight = (passiveb?: string) => {
      const { engine, state, action } = duel(
        {
          skills: { weapon, passivea: cleaner, passiveb },
          stats: { ...flat, atk: 40 },
        },
        { skills: { weapon }, stats: flat },
      )
      state.units[1]!.bonuses = { atk: 6, spd: 6, def: 0, res: 0 }
      return engine.preview(state, action)
    }
    expect(fight().attacker.combatStats.atk).toBe(52)
    expect(fight().defender.combatStats.atk).toBe(36)
    expect(fight(dull).attacker.combatStats.atk).toBe(40)
    expect(fight(dull).defender.combatStats.atk).toBe(30)
  })
})
