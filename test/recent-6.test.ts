/** The details of the base kits of books 10 and 11: conditions to transform, area Specials, limits. */
import { describe, expect, it } from 'vitest'
import type { Action, UnitSetup } from '../src/index.js'
import { duel, engineWith, sequence, skill } from './fixtures.js'

const sword = skill('w sword', { category: 'weapon', might: 10, range: 1 })
const stats = { hp: 40, atk: 40, spd: 30, def: 20, res: 20 }
let count = 0
const register = (body: object[], raw: object = {}) =>
  skill(`w${count++}`, { category: 'passiveb', ...raw }, body)
const unit = (
  id: string,
  heroId: string,
  x: number,
  passiveb?: string,
): UnitSetup => ({
  id,
  heroId,
  stats,
  position: { x, y: 2 },
  skills: { weapon: sword, ...(passiveb && { passiveb }) },
})

describe('one more condition to transform', () => {
  const transform = (condition: object) =>
    register([
      {
        timing: 'start_of_turn',
        if: condition,
        effects: [{ type: 'transform' }],
      },
    ])
  const near = { type: 'near_ally', who: 'unit', within: 2 }
  const transformed = (heroId: string, passiveb: string, ally: string) => {
    const { state } = engineWith().engine.createBattle({
      player: [unit('a', heroId, 2, passiveb), unit('b', ally, 3)],
      enemy: [unit('d', 'red', 5)],
    })
    return state.units[0]!.transformed
  }

  it('is met near a beast or a dragon', () => {
    const id = transform({ ...near, kinds: ['beast', 'dragon'] })
    expect(transformed('beast', id, 'dragon')).toBe(true)
    expect(transformed('beast', id, 'red')).toBe(false)
  })

  it('counts the adjacent allies of the other classes', () => {
    const none = transform({
      type: 'adjacent_allies',
      op: '≤',
      value: 0,
      other_than: ['beast', 'dragon'],
    })
    expect(transformed('beast', none, 'dragon')).toBe(true)
    expect(transformed('beast', none, 'red')).toBe(false)
  })

  it('does nothing for a unit without a beast weapon', () => {
    const id = transform(near)
    expect(transformed('beast', id, 'red')).toBe(true)
    expect(transformed('red', id, 'beast')).toBe(false)
  })

  it('looks for an ally from a different title', () => {
    const id = transform({ ...near, different_title: true })
    expect(transformed('beast', id, 'red')).toBe(false)
    expect(transformed('beast', id, 'PID_双界ワユ')).toBe(true)
  })
})

it('gives another action "up to twice per turn"', () => {
  const special = register(
    [
      {
        if: { type: 'initiates', who: 'unit' },
        scope: 'after_combat',
        effects: [{ type: 'another_action', target: { who: 'unit' } }],
        notes: [{ type: 'reminder', text: 'up to twice per turn' }],
        uses: 2,
        uses_per: 'turn',
      },
    ],
    { category: 'passiveb' },
  )
  const { engine } = engineWith()
  let { state } = engine.createBattle({
    player: [{ ...unit('a', 'red', 2, special), stats: { ...stats, def: 60 } }],
    enemy: [{ ...unit('d', 'red', 3), stats: { ...stats, hp: 99, def: 40 } }],
  })
  const attack: Action = { type: 'attack', unit: 'a', target: 'd' }
  const acted = [1, 2, 3].map(() => {
    state = engine.apply(state, attack).state
    return state.units[0]!.acted
  })
  expect(acted).toEqual([false, false, true])
})

it('reads the stats at the start of the battle without the Great Talents', () => {
  const skilled = register([
    {
      timing: 'start_of_turn',
      effects: [
        {
          type: 'great_talent',
          stats: ['atk'],
          value: 5,
          max: 5,
          target: { who: 'unit' },
        },
      ],
    },
    {
      if: {
        type: 'stat_threshold',
        who: 'unit',
        stat: 'atk',
        op: '≥',
        value: 41,
        at: 'start_of_battle',
      },
      scope: 'combat',
      effects: [{ type: 'damage', value: 7 }],
    },
  ])
  const skills = { weapon: sword, passiveb: skilled }
  const damage = (atk: number) =>
    sequence(duel({ skills, stats: { ...stats, atk } }, { stats }).forecast)
  // 5 more from the Great Talent, which the condition does not count
  expect(damage(40)).toMatch(/^a25\b/)
  expect(damage(41)).toMatch(/^a33\b/)
})
