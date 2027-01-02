import { describe, expect, it } from 'vitest'
import { inSpecialArea } from '../src/area.js'
import type { BattleMap, Position, UnitSetup } from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

/** The numbers of the game. */
const GROWING_FLAME = 2
const GROWING_WIND = 4
const GROWING_THUNDER = 6
const GROWING_LIGHT = 8
const OVERRIDE = 9

const sword = skill('a-sword', { category: 'weapon', might: 10, range: 1 })
const area = {
  timing: 'before_combat',
  if: { type: 'special_ready', who: 'unit' },
  effects: [{ type: 'special_aoe', percent: 100 }],
}
const wind = skill(
  'a-wind',
  { category: 'special', cd: 4, area_shape: GROWING_WIND },
  [area],
)
const override = skill(
  'a-override',
  { category: 'special', cd: 4, area_shape: OVERRIDE },
  [
    area,
    {
      if: {
        type: 'special_hits',
        who: 'unit',
        op: '≥',
        value: 2,
        notes: [
          {
            type: 'reminder',
            text: 'including target; including foes dealt 0 damage',
          },
        ],
      },
      scope: 'after_combat',
      effects: [{ type: 'another_action', target: { who: 'unit' } }],
      uses: 1,
      uses_per: 'turn',
    },
  ],
)
const unknown = [undefined, 10].map((area_shape) =>
  skill(`a-new ${area_shape}`, { category: 'special', cd: 4, area_shape }, [
    area,
  ]),
)

/** The spaces an area hits around the target, from the top; `u` is the unit. */
function draw(shape: number, unit: Position) {
  const target = { x: 3, y: 3 }
  const rows: string[] = []
  for (let y = 6; y >= 0; y--) {
    let row = ''
    for (let x = 0; x <= 6; x++) {
      const hit = inSpecialArea(shape, target, unit, { x, y })
      row += hit ? 'x' : x === unit.x && y === unit.y ? 'u' : '.'
    }
    rows.push(row)
  }
  return rows.filter((row) => row !== '.......')
}

describe('areas of the Specials', () => {
  const below = { x: 3, y: 1 }

  it('draws the ones of the wiki', () => {
    expect(draw(GROWING_FLAME, below)).toEqual([
      '..x.x..',
      '.xxxxx.',
      '..x.x..',
      '...u...',
    ])
    expect(draw(GROWING_THUNDER, { x: 1, y: 3 })).toEqual([
      '...x...',
      '...x...',
      '...x...',
      '.uxxx..',
      '...x...',
      '...x...',
      '...x...',
    ])
    expect(draw(GROWING_LIGHT, { x: 3, y: 2 })).toEqual([
      '...x...',
      '..x.x..',
      '.x.x.x.',
      '..xux..',
      '...x...',
    ])
  })

  it('keeps the square of Growing Wind centered on the target', () => {
    const square = ['..xxx..', '..xxx..', '..xxx..']
    expect(draw(GROWING_WIND, below)).toEqual([...square, '...u...'])
    expect(draw(GROWING_WIND, { x: 1, y: 1 })).toEqual([...square, '.u.....'])
  })

  it('turns Override away from the unit', () => {
    expect(draw(OVERRIDE, { x: 3, y: 2 })).toEqual([
      '..xxx..',
      '..xxx..',
      '..xxx..',
      '...u...',
    ])
    expect(draw(OVERRIDE, { x: 4, y: 3 })).toEqual([
      '.xxx...',
      '.xxxu..',
      '.xxx...',
    ])
    expect(draw(OVERRIDE, { x: 2, y: 2 })).toEqual([
      '...x...',
      '..xxx..',
      '...xxx.',
      '..u.x..',
    ])
    expect(draw(OVERRIDE, { x: 4, y: 4 })).toEqual([
      '..x.u..',
      '.xxx...',
      '..xxx..',
      '...x...',
    ])
    expect(draw(OVERRIDE, { x: 2, y: 4 })).toEqual([
      '..u.x..',
      '...xxx.',
      '..xxx..',
      '...x...',
    ])
  })
})

const foe = (id: string, x: number, y: number, res = 10): UnitSetup => ({
  id,
  heroId: 'blue',
  skills: { weapon: skillOf.lance },
  stats: { hp: 40, atk: 30, spd: 20, def: res, res },
  position: { x, y },
})
const skillOf = {
  lance: skill('a-lance', { category: 'weapon', might: 10, range: 1 }),
}

function fight(special: string, enemy: UnitSetup[], map?: BattleMap) {
  const { engine } = engineWith()
  const { state } = engine.createBattle({
    map,
    player: [
      {
        id: 'a',
        heroId: 'red',
        skills: { weapon: sword, special },
        stats: { hp: 40, atk: 30, spd: 20, def: 20, res: 20 },
        cooldown: 0,
        position: { x: 2, y: 2 },
      },
    ],
    enemy,
  })
  const action = { type: 'attack', unit: 'a', target: 'd' } as const
  const forecast = engine.preview(state, action)
  return { forecast, ...engine.apply(state, action), before: state }
}

describe('Special before combat', () => {
  it('hurts the foes around the target, with their own stats', () => {
    const { forecast, state, events } = fight(wind, [
      foe('d', 2, 3),
      foe('near', 3, 4, 15),
      foe('far', 2, 5),
    ])
    expect(forecast.attacker.aoeDamage).toBe(20)
    expect(forecast.splash).toEqual([
      { unit: 'near', damage: 15, hpBefore: 40, hpAfter: 25 },
    ])
    expect(state.units.map((u) => u.hp).slice(2)).toEqual([25, 40])
    expect(events).toContainEqual({
      type: 'hp_changed',
      unit: 'near',
      by: 'a',
      skillId: wind,
      from: 40,
      to: 25,
    })
    expect(forecast.ignored).toEqual([])
    expect(state.units.map((u) => u.hitByArea)).toEqual([
      false,
      true,
      true,
      false,
    ])
  })

  // seen in game
  it('leaves the structures of its area', () => {
    const terrain: BattleMap['terrain'] = Array.from({ length: 8 }, () =>
      Array(6).fill('plain'),
    )
    terrain[3]![3] = 'breakable'
    terrain[4]![2] = 'breakable'
    const { state } = fight(wind, [foe('d', 2, 3)], {
      width: 6,
      height: 8,
      terrain,
    })
    expect(state.map.terrain).toEqual(terrain)
  })

  it('never defeats them', () => {
    const { state } = fight(wind, [
      foe('d', 2, 3),
      { ...foe('near', 3, 4), hp: 5 },
    ])
    expect(state.units[2]!.hp).toBe(1)
  })

  it('counts the foes hit, even for 0 damage', () => {
    const alone = fight(override, [foe('d', 2, 3)])
    expect(alone.state.units[0]!.acted).toBe(true)
    const two = fight(override, [foe('d', 2, 3), foe('near', 3, 5, 50)])
    expect(two.forecast.splash[0]!.damage).toBe(0)
    expect(two.state.units[0]!.acted).toBe(false)
  })

  it('tells when it does not know the area', () => {
    for (const special of unknown) {
      const { forecast } = fight(special, [foe('d', 2, 3), foe('near', 3, 4)])
      expect(forecast.ignored.map((i) => i.kind)).toEqual(['combat'])
      expect(forecast.splash).toEqual([])
    }
  })
})
