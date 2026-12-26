/** Attire, items, Summoner Support and blessings; the sources are in docs/rules.md. */
import { describe, expect, it } from 'vitest'
import { ALLY_BOOSTS } from '../src/ally-boosts.js'
import { allyBoost, buildError, ownBoosts } from '../src/boosts.js'
import type { Hero } from '../src/data.js'
import type { Element } from '../src/types.js'
import { engineWith } from './fixtures.js'

const hero = (change: Partial<Hero> = {}): Hero => ({
  ...engineWith().db.hero('red'),
  hasResplendent: true,
  maxVignettes: 2,
  ...change,
})
const every = (n: number) => ({ hp: n, atk: n, spd: n, def: n, res: n })

describe('the hero alone', () => {
  it('adds up what it has', () => {
    const build = { resplendent: true, essence: true, vignettes: 2 }
    expect(ownBoosts(hero(), build)).toEqual(every(7))
    expect(ownBoosts(hero(), { support: 'S' })).toEqual({ ...every(2), hp: 5 })
    expect(ownBoosts(hero(), { ...build, support: 'S+' })).toEqual({
      ...every(9),
      hp: 14,
    })
  })

  it('gives their own item to Aided and Vista Heroes', () => {
    expect(ownBoosts(hero({ isAided: true }), {})).toEqual(every(1))
    expect(ownBoosts(hero({ isVista: true }), {})).toEqual(every(2))
  })

  it('refuses what the game does not allow', () => {
    const refused = (change: Partial<Hero>, build: object) =>
      buildError(hero(change), build, new Map()) !== null
    expect(refused({ hasResplendent: false }, { resplendent: true })).toBe(true)
    expect(refused({ isAided: true }, { essence: true })).toBe(true)
    expect(refused({ maxVignettes: 1 }, { vignettes: 2 })).toBe(true)
    expect(refused({}, { support: 'D' })).toBe(true)
    expect(refused({ element: 'Fire' }, { blessing: 'Fire' })).toBe(true)
    expect(refused({}, { blessing: 'Fire', vignettes: 2 })).toBe(false)
  })
})

describe('blessings', () => {
  const legendary = hero({
    id: ALLY_BOOSTS.spd[0],
    kind: 'legendary',
    element: 'Water',
  })
  const mythic = hero({
    id: ALLY_BOOSTS.atk[0],
    kind: 'mythic',
    element: 'Light',
  })
  const seasons: Element[] = ['Water', 'Light']

  it('need the same element, in its season', () => {
    const boost = allyBoost(hero(), ['Water'], legendary, seasons)
    expect(boost).toEqual({ hp: 3, spd: 3 })
    expect(allyBoost(hero(), ['Light'], mythic, seasons)).toEqual({
      hp: 5,
      atk: 3,
    })
    expect(allyBoost(hero(), ['Fire'], legendary, seasons)).toEqual({})
    expect(allyBoost(hero(), ['Water'], legendary, ['Fire'])).toEqual({})
    expect(allyBoost(hero(), ['Water'], hero(), seasons)).toEqual({})
  })

  it('Legendary and Mythic Heroes get the boosts of each other', () => {
    const get = (to: Hero, from: Hero, active = seasons) =>
      allyBoost(to, [], from, active).hp
    expect(get(legendary, mythic)).toBe(5)
    expect(get(mythic, legendary)).toBe(3)
    expect(get(legendary, mythic, ['Light'])).toBeUndefined()
    expect(get(legendary, legendary)).toBeUndefined()
    const chosen = hero({ kind: 'chosen', element: 'Fire' })
    expect(get(chosen, legendary, ['Fire', 'Water'])).toBe(3)
    expect(get(chosen, mythic, ['Fire', 'Light'])).toBe(5)
    const same = hero({ kind: 'chosen', element: 'Water' })
    expect(get(same, legendary)).toBeUndefined()
  })
})
