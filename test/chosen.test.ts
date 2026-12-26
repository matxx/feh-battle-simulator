/** What Chosen Heroes grant; the sources are in docs/rules.md. */
import { describe, expect, it } from 'vitest'
import { blessingsOf } from '../src/boosts.js'
import type { BattleSetup, Build, Element, Stats } from '../src/types.js'
import { engineWith, sequence, skill } from './fixtures.js'

skill('chosen_sword', { category: 'weapon', might: 0, range: 1 })
const blaze = skill('chosen_blaze', { category: 'special', cd: 2 }, [
  { effects: [{ type: 'special_aoe', percent: 100 }] },
])
const negate = skill('chosen_negate', { category: 'passiveb' }, [
  { effects: [{ type: 'triangle_advantage', color: 'red' }] },
])

const FIRE: Build = { chosenBy: { hero: 'chosen_fire' } }
const { engine, db } = engineWith()
const stats: Stats = { hp: 99, atk: 50, spd: 30, def: 30, res: 30 }

interface Options {
  hero?: string
  foe?: string
  build?: Build
  foeBuild?: Build
  foeSkill?: string
  arena?: boolean
  seasons?: Element[]
  special?: string
  /** The enemy attacks. */
  enemy?: boolean
}

function fight(options: Options = {}) {
  const { hero = 'red', foe = 'green', build = FIRE, foeBuild } = options
  const { arena = true, seasons = ['Fire'] } = options
  const unit = (id: string, heroId: string, y: number, build?: Build) => ({
    ...{ id, heroId, stats, build, position: { x: 2, y } },
    skills: { weapon: 'chosen_sword' },
  })
  const setup: BattleSetup = {
    arena,
    seasons,
    player: [unit('a', hero, 0, build)],
    enemy: [unit('d', foe, 1, foeBuild)],
  }
  if (options.foeSkill) setup.enemy[0]!.skills.passiveb = options.foeSkill
  if (options.special)
    Object.assign(setup.player[0]!, {
      skills: { ...setup.player[0]!.skills, special: options.special },
      cooldown: 0,
    })
  let { state } = engine.createBattle(setup)
  if (options.enemy) state = engine.apply(state, { type: 'end_phase' }).state
  const [by, to] = options.enemy ? ['d', 'a'] : ['a', 'd']
  return engine.preview(state, { type: 'attack', unit: by!, target: to! })
}

describe('the stats', () => {
  const grown = (build: Build) => engine.stats('red', {}, build)

  it('are those of one Dragonflower for each merge', () => {
    const chosenBy = { hero: 'chosen_fire', merges: 7 }
    expect(grown({ chosenBy })).toEqual(grown({ dragonflowers: 7 }))
    expect(grown(FIRE)).toEqual(grown({}))
  })

  it('start again from HP after the Dragonflowers', () => {
    const chosenBy = { hero: 'chosen_fire', merges: 1 }
    const flowers = grown({ dragonflowers: 2 })
    expect(grown({ dragonflowers: 2, chosenBy })).toEqual({
      ...flowers,
      hp: flowers.hp + 1,
    })
  })

  it('need a Chosen Hero, not the same one', () => {
    const chosenBy = (hero: string, merges = 0) => ({
      chosenBy: { hero, merges },
    })
    expect(() => grown(chosenBy('blue'))).toThrow('not a Chosen Hero')
    expect(() => grown(chosenBy('chosen_fire', 11))).toThrow('merges')
    const itself = () => engine.stats('chosen_fire', {}, FIRE)
    expect(itself).toThrow('itself')
    const other = () => engine.stats('chosen_wind', {}, FIRE)
    expect(other).not.toThrow()
  })

  it('go to only one hero of a team', () => {
    const unit = (x: number) => ({
      ...{ heroId: 'red', skills: {}, build: FIRE, position: { x, y: 0 } },
    })
    const foe = { ...unit(0), position: { x: 0, y: 7 } }
    const start = (count: number) => () =>
      engine.createBattle({
        player: Array.from({ length: count }, (_, x) => unit(x)),
        enemy: [foe],
      })
    expect(start(1)).not.toThrow()
    expect(start(2)).toThrow('only one hero')
  })
})

describe('the boost in Arena', () => {
  // red against green: 50 + 20% − 30 = 30, and 50 − 20% − 30 = 10 back
  it('is +20 and −20 damage with weapon-triangle advantage', () => {
    expect(sequence(fight({ arena: false }))).toBe('a30 d10')
    const forecast = fight()
    expect(sequence(forecast)).toBe('a50 d0')
    expect(forecast.attacker.damage).toBe(50)
    expect(sequence(fight({ enemy: true }))).toBe('d0 a50')
  })

  it('needs the season, and this advantage', () => {
    expect(sequence(fight({ seasons: ['Water'] }))).toBe('a30 d10')
    expect(sequence(fight({ foe: 'red' }))).toBe('a20 d20')
    expect(sequence(fight({ foeSkill: negate }))).toBe('a20 d20')
  })

  it('is not for area-of-effect Specials', () => {
    const forecast = fight({ special: blaze })
    expect(forecast.attacker.aoeDamage).toBe(20)
    expect(sequence(forecast)).toBe('a50 d0')
  })

  it('is for the player only', () => {
    const forecast = fight({
      hero: 'green',
      foe: 'red',
      build: {},
      foeBuild: FIRE,
    })
    expect(sequence(forecast)).toBe('a10 d30')
  })

  it('gives the advantage to a colorless hero against colorless foes', () => {
    const forecast = fight({ hero: 'archer', foe: 'healer' })
    expect(forecast.attacker.triangle).toBe(1)
    expect(sequence(forecast)).toMatch(/^a50 d0/)
    expect(fight({ hero: 'archer', foe: 'red' }).attacker.triangle).toBe(0)
    expect(fight({ hero: 'red', foe: 'healer' }).attacker.triangle).toBe(0)
  })

  it('concerns a Legendary Hero of the same element only', () => {
    expect(sequence(fight({ hero: 'legend_fire' }))).toBe('a50 d0')
    const seasons: Element[] = ['Fire', 'Wind']
    expect(sequence(fight({ hero: 'legend_wind', seasons }))).toBe('a30 d10')
    expect(sequence(fight({ hero: 'chosen_wind', foe: 'red' }))).toBe('a50 d0')
  })
})

describe('the blessing in Arena', () => {
  const chosen = db.hero('chosen_fire')
  const inArena = { arena: true, seasons: ['Fire'] as Element[] }
  const get = (hero: string, build: Build = {}, setup: object = inArena) =>
    blessingsOf(db.hero(hero), build, chosen, setup)

  it('comes besides the one of the hero, in season', () => {
    expect(get('red')).toEqual(['Fire'])
    expect(get('red', { blessing: 'Wind' })).toEqual(['Wind', 'Fire'])
    expect(get('red', {}, { ...inArena, arena: false })).toEqual([])
    expect(get('red', {}, { ...inArena, seasons: ['Wind'] })).toEqual([])
  })

  it('goes to a Chosen Hero, not to a Legendary one', () => {
    expect(get('chosen_wind')).toEqual(['Fire'])
    expect(get('legend_fire')).toEqual([])
  })
})
