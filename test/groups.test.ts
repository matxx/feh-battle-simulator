/** Skills acting in the combats of other units, and statuses. */
import { describe, expect, it } from 'vitest'
import type { UnitSetup } from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

const all = ['atk', 'spd', 'def', 'res']
const change = (value: unknown, stats = all) => [
  { type: 'stat_change', stats, value },
]
const sword = skill('sword', { category: 'weapon', might: 10, range: 1 })

const drive = skill('drive', { category: 'passivec' }, [
  {
    for: { who: 'allies', within: 2 },
    scope: 'combat',
    effects: [
      { type: 'grant', items: change(4), target: { who: 'unit' } },
      { type: 'damage', value: 7 },
      {
        type: 'heal',
        value: 5,
        target: { who: 'unit' },
        scope: 'after_combat',
      },
    ],
  },
])
const aura = skill('aura', { category: 'passivec' }, [
  {
    for: { who: 'foes', rows: 3, columns: 3 },
    scope: 'combat',
    effects: [
      { type: 'inflict', items: change(-5, ['def']), target: { who: 'foe' } },
      { type: 'damage_taken', who: 'foe', value: 10 },
      { type: 'prevent_follow_up', who: 'foe' },
    ],
  },
])
const ownerCondition = skill('owner condition', { category: 'passivec' }, [
  {
    for: { who: 'allies', within: 2 },
    if: { type: 'hp_percent', who: 'unit', op: '≥', value: 50 },
    effects: [{ type: 'grant', items: change(4), target: { who: 'unit' } }],
  },
])

const unit = (id: string, x: number, y: number, more = {}): UnitSetup => ({
  id,
  heroId: 'red',
  skills: { weapon: sword },
  position: { x, y },
  ...more,
})
const fight = { type: 'attack', unit: 'a', target: 'd' } as const

/** `a` attacks `d` with `helper` next to it. */
function helped(skills: UnitSetup['skills'], x = 1, enemy: UnitSetup[] = []) {
  const { engine } = engineWith()
  const { state } = engine.createBattle({
    player: [unit('a', 0, 0, { hp: 20 }), unit('helper', x, 0, { skills })],
    enemy: [unit('d', 0, 1), ...enemy],
  })
  return { engine, state, forecast: engine.preview(state, fight) }
}

describe('effects given to a group', () => {
  it('gives allies the whole effect, in and after their combat', () => {
    const { engine, state, forecast } = helped({ passivec: drive })
    const alone = helped({}).forecast
    expect(forecast.attacker.combatStats.atk).toBe(44)
    expect(forecast.attacker.damage).toBe(alone.attacker.damage! + 4 + 7)
    expect(forecast.defender.combatStats).toEqual(alone.defender.combatStats)
    const after = engine.apply(state, fight)
    expect(after.events).toContainEqual(
      expect.objectContaining({
        type: 'hp_changed',
        unit: 'a',
        from: forecast.attacker.hpAfter,
        to: forecast.attacker.hpAfter + 5,
      }),
    )
  })

  it('stops at the edge of the area, and never concerns the owner', () => {
    expect(
      helped({ passivec: drive }, 3).forecast.attacker.combatStats.atk,
    ).toBe(40)
    const { engine } = engineWith()
    const { state } = engine.createBattle({
      player: [unit('a', 0, 0, { skills: { weapon: sword, passivec: drive } })],
      enemy: [unit('d', 0, 1)],
    })
    expect(engine.preview(state, fight).attacker.combatStats.atk).toBe(40)
  })

  it('weakens foes in the combats of allies and of the owner', () => {
    const alone = helped({}).forecast
    const { forecast } = helped({ passivec: aura })
    expect(forecast.defender.combatStats.def).toBe(15)
    expect(forecast.attacker.damage).toBe(alone.attacker.damage! + 5 + 10)
    expect(forecast.defender.damage).toBe(alone.defender.damage)
    // a second foe with the skill has no effect on its own ally
    const same = helped({}, 1, [
      unit('e', 1, 1, { skills: { passivec: aura } }),
    ])
    expect(same.forecast.defender.combatStats.def).toBe(20)
    expect(same.forecast.attacker.combatStats.def).toBe(15)
  })

  it('reports a condition which may be about the owner instead of guessing', () => {
    const { forecast } = helped({ passivec: ownerCondition })
    expect(forecast.attacker.combatStats.atk).toBe(40)
    expect(forecast.ignored).toEqual([
      expect.objectContaining({ unit: 'helper', kind: 'combat' }),
    ])
  })
})

describe('targets around a foe', () => {
  const penalty = [{ type: 'penalty', stats: ['def'], value: 7 }]
  const enemies = [unit('e', 1, 1), unit('far', 4, 4)]
  const penalized = (units: { id: string; penalties: { def: number } }[]) =>
    units.filter((u) => u.penalties.def === 7).map((u) => u.id)

  it('runs a keyword from its definition: the target and the foes near it', () => {
    const dagger = skill(
      'dagger',
      { category: 'weapon', might: 5, range: 1 },
      [{ effects: [{ type: 'keyword', keyword: 'Dagger 7' }] }],
      '',
      {
        'Dagger 7': [
          {
            timing: 'after_combat',
            if: { type: 'attacked', who: 'unit' },
            effects: [
              {
                type: 'inflict',
                items: penalty,
                target: {
                  who: 'foes',
                  include: 'target',
                  within: 2,
                  of: 'target',
                },
              },
            ],
          },
        ],
      },
    )
    const { engine } = engineWith()
    const { state } = engine.createBattle({
      player: [unit('a', 0, 0, { skills: { weapon: dagger } })],
      enemy: [unit('d', 0, 1), ...enemies],
    })
    expect(penalized(engine.apply(state, fight).state.units)).toEqual([
      'd',
      'e',
    ])
  })

  it('finds the nearest foes and those near them', () => {
    const smoke = (splash?: number) =>
      skill(`smoke ${splash}`, { category: 'passivec' }, [
        {
          timing: 'start_of_turn',
          effects: [
            {
              type: 'inflict',
              items: penalty,
              target: { who: 'nearest_foes', ...(splash && { splash }) },
            },
          ],
        },
      ])
    const ids = [smoke(), smoke(2)]
    const { engine } = engineWith()
    const found = ids.map((passivec) =>
      penalized(
        engine.createBattle({
          player: [unit('a', 0, 0, { skills: { passivec } })],
          enemy: [unit('d', 0, 1), ...enemies],
        }).state.units,
      ),
    )
    expect(found).toEqual([['d'], ['d', 'e']])
  })
})

describe('statuses', () => {
  const each = (expr: string, more = {}) => ({ expr, ...more })
  const definitions = {
    Doubler: [
      {
        effects: [
          {
            type: 'grant',
            items: change(each("current bonus on each of unit's stats")),
            target: { who: 'unit' },
            scope: 'combat',
          },
        ],
      },
      { effects: [{ type: 'stat_bonus_independent' }] },
    ],
    Sabotage: [
      {
        effects: [
          {
            type: 'inflict',
            items: change(
              each(
                'highest penalty on each stat between unit and allies within 2 spaces of unit',
              ),
            ),
            target: { who: 'unit' },
            scope: 'combat',
          },
        ],
      },
    ],
    Shackle: [
      {
        effects: [
          {
            type: 'inflict',
            items: change(
              each(
                'number of Penalty effects active on unit + 4, excluding stat penalties',
                { max: 8 },
              ),
              ['spd'],
            ),
            target: { who: 'unit' },
            scope: 'combat',
          },
        ],
      },
    ],
    Mystery: [{ effects: [{ type: 'text', text: 'Does something' }] }],
  }
  const start = (
    kind: 'grant' | 'inflict',
    items: unknown[],
    target: unknown,
  ) => [{ timing: 'start_of_turn', effects: [{ type: kind, items, target }] }]
  const status = (name: string) => ({ type: 'status', status: name })
  skill('definitions', {}, [], '', definitions)

  const rally = skill(
    'rally',
    { category: 'passivea' },
    start(
      'grant',
      [
        { type: 'bonus', stats: ['atk'], value: 6 },
        { type: 'bonus', stats: ['def'], value: 3 },
        status('Doubler'),
      ],
      { who: 'unit' },
    ),
  )
  const curse = skill(
    'curse',
    { category: 'passiveb' },
    start(
      'inflict',
      [
        { type: 'penalty', stats: ['res'], value: 5 },
        status('Sabotage'),
        status('Shackle'),
        status('Mystery'),
      ],
      { who: 'foes', within: 5 },
    ),
  )

  it('runs their definitions, stat by stat', () => {
    const { engine } = engineWith()
    const { state } = engine.createBattle({
      player: [
        unit('a', 0, 0, {
          skills: { weapon: sword, passivea: rally, passiveb: curse },
        }),
      ],
      enemy: [unit('d', 0, 1)],
    })
    const f = engine.preview(state, fight)
    expect(f.attacker.combatStats).toEqual({
      atk: 52,
      spd: 30,
      def: 26,
      res: 15,
    })
    // Res: -5, then -5 again; Spd: 3 statuses + 4
    expect(f.defender.combatStats).toEqual({
      atk: 40,
      spd: 23,
      def: 20,
      res: 5,
    })
  })

  it('reports the statuses it does not understand', () => {
    const { engine } = engineWith()
    const { state } = engine.createBattle({
      player: [unit('a', 0, 0, { skills: { weapon: sword, passiveb: curse } })],
      enemy: [unit('d', 0, 1)],
    })
    expect(engine.preview(state, fight).ignored).toEqual([
      expect.objectContaining({ unit: 'd', skill: 'Mystery' }),
    ])
  })
})

it('lets a staff deal full damage when a skill says so', () => {
  const staff = skill('staff', { category: 'weapon', might: 10, range: 2 })
  const wrathful = skill('wrathful', { category: 'passiveb' }, [
    { rule: 'staff_full_damage' },
  ])
  const hit = (skills: UnitSetup['skills']) => {
    const { engine } = engineWith()
    const { state } = engine.createBattle({
      player: [{ id: 'a', heroId: 'healer', skills, position: { x: 0, y: 0 } }],
      enemy: [unit('d', 0, 2)],
    })
    return engine.preview(state, fight).attacker.damage
  }
  // 40 - 15
  expect(hit({ weapon: staff })).toBe(12)
  expect(hit({ weapon: staff, passiveb: wrathful })).toBe(25)
})
