/** Merges, Dragonflowers and traits: https://feheroes.fandom.com/wiki/Merge_Allies and /Use_Dragonflowers. */
import { describe, expect, it } from 'vitest'
import { buildError } from '../src/boosts.js'
import { grow } from '../src/growth.js'
import { STATS, type Build, type Stats } from '../src/types.js'
import { duel, engineWith, skill } from './fixtures.js'

const stats = (...values: number[]) =>
  Object.fromEntries(STATS.map((stat, i) => [stat, values[i]])) as Stats
// Olwen: Blue Mage Knight, the example of the wiki
const olwen = {
  level1: stats(17, 7, 8, 5, 6),
  growthRates: stats(40, 45, 60, 35, 55),
}
const nowi = {
  level1: stats(17, 6, 5, 6, 5),
  growthRates: stats(65, 65, 50, 55, 50),
}

/** What a build adds to another, stat by stat. */
function gain(hero: typeof olwen, build: Build, from: Build = {}) {
  const [before, after] = [grow(hero, from), grow(hero, build)]
  return STATS.map((stat) => after[stat] - before[stat])
}

describe('merges', () => {
  it('raise two stats each, in the order of level 1, and three more the first time', () => {
    expect(gain(olwen, { merges: 1 })).toEqual([2, 1, 2, 0, 0])
    const next = (merges: number) =>
      gain(olwen, { merges }, { merges: merges - 1 })
    expect(next(2)).toEqual([0, 1, 0, 0, 1])
    expect(next(3)).toEqual([1, 0, 0, 1, 0])
    expect(next(4)).toEqual([0, 1, 1, 0, 0])
    expect(next(5)).toEqual([0, 0, 0, 1, 1])
    expect(next(6)).toEqual([1, 0, 1, 0, 0])
    expect(gain(olwen, { merges: 10 })).toEqual([5, 5, 5, 4, 4])
  })

  it('remove the bane, and follow the order the traits give', () => {
    const traits = { boon: 'atk', bane: 'res' } as const
    const next = (merges: number) =>
      gain(olwen, { ...traits, merges }, { ...traits, merges: merges - 1 })
    // 55% → 50% costs 3 points of Res
    expect(next(1)).toEqual([1, 1, 0, 0, 3])
    expect(next(2)).toEqual([0, 0, 1, 1, 0])
    expect(next(3)).toEqual([1, 0, 0, 0, 1])
    expect(next(4)).toEqual([0, 1, 1, 0, 0])
  })
})

describe('traits', () => {
  it('change a stat by 3, or 4 for some growth rates', () => {
    expect(gain(nowi, { boon: 'atk', bane: 'def' })).toEqual([0, 3, 0, -3, 0])
    // 70% → 75%, and 50% → 45%
    const hero = { ...nowi, growthRates: stats(65, 70, 50, 55, 50) }
    expect(gain(hero, { boon: 'atk', bane: 'res' })).toEqual([0, 4, 0, 0, -4])
  })

  it('ascended boon: cancels a bane, then counts once merged', () => {
    const build = { boon: 'atk', bane: 'def', ascended: 'def' } as const
    expect(gain(nowi, build)).toEqual([0, 3, 0, 0, 0])
    expect(grow(nowi, { ...build, merges: 1 }).def).toBe(
      grow(nowi, { ascended: 'def' }).def,
    )
  })

  it('ascended boon: no more point from the first merge of a neutral hero', () => {
    const from = { ascended: 'spd' } as const
    expect(gain(olwen, { ...from, merges: 1 }, from)).toEqual([2, 1, 1, 0, 1])
  })
})

it('Dragonflowers raise HP, then the other stats from the highest at level 1', () => {
  const next = (dragonflowers: number) =>
    gain(olwen, { dragonflowers }, { dragonflowers: dragonflowers - 1 })
  expect([1, 2, 3, 4, 5, 6].map((n) => next(n).indexOf(1))).toEqual([
    0, 2, 1, 4, 3, 0,
  ])
  const ties = { boon: 'atk', bane: 'res' } as const
  expect(gain(olwen, { ...ties, dragonflowers: 2 }, ties)).toEqual([
    1, 1, 0, 0, 0,
  ])
})

describe('in a battle', () => {
  it('refuses what the game does not allow', () => {
    const { db, engine } = engineWith()
    const hero = db.hero('red')
    const wrong: Build[] = [
      { merges: 11 },
      { merges: 1.5 },
      { dragonflowers: 11 },
      { boon: 'atk' },
      { boon: 'atk', bane: 'atk' },
      { boon: 'atk', bane: 'spd', ascended: 'atk' },
    ]
    for (const build of wrong) {
      expect(buildError(hero, build, new Map())).not.toBeNull()
      expect(() => engine.stats('red', {}, build)).toThrow()
    }
    expect(
      buildError(hero, { ascended: 'atk', merges: 10 }, new Map()),
    ).toBeNull()
  })

  it('counts the Dragonflowers for the skills which depend on them', () => {
    const weapon = skill('df-weapon', { category: 'weapon', range: 1 })
    const passivea = skill('df-steps', {}, [
      {
        scope: 'combat',
        effects: [
          {
            type: 'grant',
            items: [{ stats: ['atk'], value: 'X', type: 'stat_change' }],
            target: { who: 'unit' },
          },
        ],
        variables: {
          X: {
            cases: [
              {
                if: { type: 'dragonflowers', who: 'unit', op: '≥', value: 5 },
                value: { formula: 7 },
              },
              { value: { formula: { dragonflowers: 'unit' } } },
            ],
          },
        },
      },
    ])
    const bonus = (dragonflowers: number) => {
      const { forecast } = duel(
        { skills: { weapon, passivea }, build: { dragonflowers } },
        { skills: { weapon } },
      )
      const { combatStats, visibleStats } = forecast.attacker
      return combatStats.atk - visibleStats.atk
    }
    expect([0, 3, 5].map(bonus)).toEqual([0, 3, 7])
  })
})
