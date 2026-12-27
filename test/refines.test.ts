/** What only the refined weapons do. */
import { describe, expect, it } from 'vitest'
import type { Action, BattleState, UnitSetup } from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

const ALL = ['atk', 'spd', 'def', 'res']
let count = 0
const passive = (sentences: object[], category = 'passiveb') =>
  skill(`refine ${count++}`, { category }, sentences)
const grant = (stats: string[], value: unknown, target: object) => ({
  type: 'grant',
  items: [{ type: 'stat_change', stats, value }],
  target,
})
const visible = (type: string, stats: string[], value: number) => ({
  type: type === 'bonus' ? 'grant' : 'inflict',
  items: [{ type, stats, value }],
  target: { who: type === 'bonus' ? 'unit' : 'foes', map: true },
})

const sword = skill(
  'refine sword',
  { category: 'weapon', might: 10, range: 1 },
  [],
)
const sing = skill('refine sing', { category: 'assist', range: 1 }, [
  { effects: [{ type: 'another_action', target: { who: 'target_ally' } }] },
  { notes: [{ type: 'sing_or_dance' }] },
])
const special = skill('refine special', { category: 'special', cd: 3 }, [
  {
    timing: 'special_triggers',
    effects: [{ type: 'damage', value: 10 }],
  },
])

const unit = (
  id: string,
  x: number,
  y: number,
  skills: object = {},
  more: Partial<UnitSetup> = {},
): UnitSetup => ({
  id,
  heroId: 'red',
  skills: { weapon: sword, ...skills },
  position: { x, y },
  stats: { hp: 60, atk: 40, spd: 30, def: 20, res: 20 },
  ...more,
})
const foe = unit('foe', 2, 3)
let { engine } = engineWith()
const start = (
  player: UnitSetup[],
  enemy: UnitSetup[] = [foe],
  owned: [string, string][] = [],
) => {
  engine = engineWith(owned).engine
  return engine.createBattle({ player, enemy }).state
}
const get = (state: BattleState, id: string) =>
  state.units.find((u) => u.id === id)!
const attack: Action = { type: 'attack', unit: 'a', target: 'foe' }
const atk = (state: BattleState) =>
  engine.preview(state, attack).attacker.combatStats.atk

describe('areas and targets of the refined weapons', () => {
  it('needs both limits of "5 rows and 3 columns"', () => {
    const target = { who: 'allies', rectangle: { rows: 5, columns: 3 } }
    const passivec = passive(
      [{ scope: 'combat', effects: [grant(['atk'], 5, target)] }],
      'passivec',
    )
    const with_ = (x: number, y: number) =>
      atk(start([unit('a', 2, 2), unit('b', x, y, { passivec })]))
    expect(with_(3, 4)).toBe(45)
    expect(with_(4, 2)).toBe(40)
    expect(with_(2, 5)).toBe(40)
  })

  it('charges the magic and staff allies, and the support partner', () => {
    const passivec = passive(
      [
        {
          timing: 'start_of_turn',
          effects: [
            {
              type: 'cooldown_count',
              value: -2,
              target: {
                who: 'allies',
                include: 'unit',
                within: 2,
                weapons: ['magic', 'staff'],
                or_partner: true,
                cooldown_from_max: 0,
              },
            },
          ],
        },
      ],
      'passivec',
    )
    const slow = { special }
    engine = engineWith().engine
    const { state } = engine.createBattle({
      player: [
        unit('a', 2, 2, { ...slow, passivec }),
        unit('partner', 2, 1, slow),
        unit('mage', 1, 2, slow, { heroId: 'mage' }),
        unit('other', 3, 2, slow),
      ],
      enemy: [foe],
      supports: [{ units: ['a', 'partner'], rank: 'S' }],
    })
    const cooldowns = ['a', 'partner', 'mage', 'other'].map(
      (id) => get(state, id).cooldown,
    )
    expect(cooldowns).toEqual([1, 1, 1, 3])
  })

  it('knows the beasts who can equip Sing or Dance, whatever they have', () => {
    const passiveb = passive([
      {
        if: {
          type: 'target_exists',
          target: {
            who: 'allies',
            within: 3,
            weapons: ['beast'],
            refresher: true,
          },
        },
        scope: 'combat',
        effects: [grant(['atk'], 5, { who: 'unit' })],
      },
    ])
    const with_ = (owned: [string, string][]) =>
      atk(
        start(
          [
            unit('a', 2, 2, { passiveb }),
            unit('b', 2, 1, {}, { heroId: 'beast' }),
          ],
          [foe],
          owned,
        ),
      )
    expect(with_([])).toBe(40)
    expect(with_([['beast', sing]])).toBe(45)
  })
})

describe('immunity to every penalty', () => {
  const inflicted = passive([
    {
      timing: 'start_of_turn',
      effects: [
        visible('penalty', ['atk'], -5),
        {
          type: 'inflict',
          items: [{ type: 'status', status: 'Gravity' }],
          target: { who: 'foes', map: true },
        },
      ],
    },
  ])
  const immune = passive(
    [
      {
        effects: [
          { type: 'immune', statuses: ['Penalty'], target: { who: 'unit' } },
        ],
      },
      { timing: 'start_of_turn', effects: [visible('bonus', ['spd'], 6)] },
    ],
    'passivea',
  )
  const seen = (skills: object) => {
    const state = start(
      [unit('a', 2, 2, { passiveb: inflicted })],
      [unit('foe', 2, 3, skills)],
    )
    return get(state, 'foe')
  }

  it('stops the statuses and the penalties of the stats', () => {
    expect(seen({}).penalties.atk).toBe(5)
    expect(seen({}).negativeStatuses).toEqual(['Gravity'])
    expect(seen({ passivea: immune }).penalties.atk).toBe(0)
    expect(seen({ passivea: immune }).negativeStatuses).toEqual([])
  })

  it('lets the bonuses through', () => {
    const state = start([unit('a', 2, 2, { passivea: immune })])
    expect(get(state, 'a').bonuses.spd).toBe(6)
  })
})

describe('amounts and moments', () => {
  it('takes the highest of each stat among the nearest allies', () => {
    const value = {
      expr: '',
      formula: {
        sum: [
          8,
          {
            percent: 10,
            term: { ally_stat: { who: 'nearest_ally' }, at: 'start_of_combat' },
          },
        ],
      },
    }
    const passiveb = passive([
      { scope: 'combat', effects: [grant(ALL, value, { who: 'unit' })] },
    ])
    const ally = (id: string, x: number, y: number, a: number, s: number) =>
      unit(id, x, y, {}, { stats: { hp: 60, atk: a, spd: s, def: 0, res: 0 } })
    const state = start([
      unit('a', 2, 2, { passiveb }),
      ally('b', 1, 2, 50, 20),
      ally('c', 3, 2, 30, 40),
      ally('far', 2, 0, 90, 90),
    ])
    const { combatStats } = engine.preview(state, attack).attacker
    expect([combatStats.atk, combatStats.spd]).toEqual([53, 42])
  })

  it('acts at the start of both phases and after the action', () => {
    const passivec = passive(
      [
        {
          timing: 'start_of_phase_and_after_action',
          scope: 'next_action',
          effects: [visible('penalty', ['atk'], -5)],
        },
      ],
      'passivec',
    )
    const state = start([unit('a', 2, 1, { passivec })], [unit('foe', 2, 5)])
    expect(get(state, 'foe').penalties.atk).toBe(5)
    get(state, 'foe').penalties.atk = 0
    const next = engine.apply(state, {
      type: 'move',
      unit: 'a',
      to: { x: 2, y: 0 },
    }).state
    expect(get(next, 'foe').penalties.atk).toBe(5)
  })
})
