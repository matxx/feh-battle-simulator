import { expect, it } from 'vitest'
import { describe as text } from '../src/describe.js'

const stats = (value: unknown, ...names: string[]) => ({
  type: 'stat_change',
  stats: names,
  value,
})
const hp = { type: 'hp_percent', who: 'unit', op: '≥', value: 25 }

it.each([
  [
    'Grants Atk/Spd+6 and 【Vantage】 to allies within 2 spaces of unit',
    {
      type: 'grant',
      items: [stats(6, 'atk', 'spd'), { type: 'status', status: 'Vantage' }],
      target: { who: 'allies', within: 2 },
    },
  ],
  [
    "If unit's HP ≥ 25%, and foe initiates combat: inflicts Def-5 on foe",
    {
      if: [hp, { type: 'initiates', who: 'foe' }],
      effect: {
        type: 'inflict',
        items: [stats(-5, 'def')],
        target: { who: 'foe' },
      },
    },
  ],
  [
    'Deals +X damage; X = number of allies on the map (max 9)',
    {
      type: 'damage',
      value: 'X',
      variables: {
        X: {
          cases: [{ value: { expr: 'number of allies on the map' } }],
          max: 9,
        },
      },
    },
  ],
  [
    "Deals damage = 20% of foe's Atk",
    { type: 'damage', value: { percent: 20, stat: 'atk', of: 'foe' } },
  ],
  [
    'There are no allies within 1 space of unit',
    { type: 'near_ally', who: 'unit', within: 1, negated: true },
  ],
  [
    'At start of turn, for allies within 2 spaces of unit: restores 10 HP to unit',
    {
      timing: 'start_of_turn',
      for: { who: 'allies', within: 2 },
      effects: [{ type: 'heal', value: 10, target: { who: 'unit' } }],
    },
  ],
  ['The text of the game', { type: 'text', text: 'the text  of the game' }],
  // a type without its own words
  ['Foe: time travel (turns 2)', { type: 'time_travel', who: 'foe', turns: 2 }],
])('says "%s"', (expected, node) => {
  expect(text(node)).toBe(expected)
})
