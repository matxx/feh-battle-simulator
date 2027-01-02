/** More effects of the heroes of books 10 and 11. */
import { describe, expect, it } from 'vitest'
import type { UnitSetup } from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

const sword = skill('q sword', { category: 'weapon', might: 10, range: 1 })
const stats = { hp: 90, atk: 40, spd: 30, def: 20, res: 20 }
let count = 0
const passive = (clause: object, category = 'passiveb') =>
  skill(`q${count++}`, { category: category as any }, [clause]) // eslint-disable-line @typescript-eslint/no-explicit-any
const special = (cd: number, body: object[]) =>
  skill(`q${count++}`, { category: 'special', cd }, body)
const combat = (...effects: object[]) => passive({ scope: 'combat', effects })
const when = (condition: object) =>
  passive({
    if: condition,
    scope: 'combat',
    effects: [{ type: 'damage', value: 7 }],
  })
const unit = (
  id: string,
  x: number,
  y: number,
  skills: object = {},
  more = {},
): UnitSetup => ({
  id,
  heroId: 'red',
  stats,
  skills: { weapon: sword, ...skills },
  position: { x, y },
  ...more,
})
const fight = { type: 'attack', unit: 'a', target: 'd' } as const

/** `a` attacks `d`, with other units around. */
function battle(own: object, foe: object = {}, others: UnitSetup[] = []) {
  const { engine } = engineWith()
  const { state } = engine.createBattle({
    player: [unit('a', 1, 1, own), ...others],
    enemy: [unit('d', 1, 2, foe)],
  })
  return { engine, state }
}
/** The attacks, once checked that every skill was understood. */
const hits = (own: object, foe: object = {}, others: UnitSetup[] = []) => {
  const { engine, state } = battle(own, foe, others)
  const forecast = engine.preview(state, fight)
  expect(forecast.ignored).toEqual([])
  return forecast.sequence.map((s) => `${s.by}${s.damage}`)
}

describe('skills given to allies', () => {
  const gift = (area: object) =>
    passive(
      {
        gain: { who: 'allies', ...area },
        skill: [{ scope: 'combat', effects: [{ type: 'damage', value: 7 }] }],
      },
      'passivec',
    )
  it('run in the combats of these allies', () => {
    const passivec = gift({ within: 2 })
    expect(hits({}, {}, [unit('b', 0, 1, { passivec })])[0]).toBe('a27')
    expect(hits({ passivec })[0]).toBe('a20')
  })
  it('reach rows and columns, not the corners', () => {
    const passivec = gift({ rows: 1, columns: 1 })
    expect(hits({}, {}, [unit('b', 5, 1, { passivec })])[0]).toBe('a27')
    expect(hits({}, {}, [unit('b', 0, 0, { passivec })])[0]).toBe('a20')
  })
})

describe('the attacks', () => {
  it('start with the foe when it is given Vantage', () => {
    expect(hits({ passiveb: combat({ type: 'foe_vantage' }) })).toEqual([
      'd20',
      'a20',
    ])
  })
  it('deal a percentage of the damage before reductions', () => {
    const passiveb = passive({
      scope: 'combat',
      effects: [
        { type: 'damage_reduction', percent: 50, strikes: 'all' },
        { type: 'reflect_damage', strikes: 'all', percent: 40 },
      ],
    })
    // 20 before the reduction
    expect(hits({}, { passiveb })).toEqual(['a10', 'd28'])
    // two strikes do not add up
    const twice = passive({
      scope: 'combat',
      effects: [{ type: 'attacks_twice', who: 'unit' }],
    })
    expect(hits({ passiveb: twice }, { passiveb })).toEqual([
      'a10',
      'a10',
      'd28',
    ])
  })
})

describe('conditions', () => {
  it('know the color of the foe', () => {
    const red = when({ type: 'color', who: 'foe', color: 'red' })
    const blue = when({ type: 'color', who: 'foe', color: 'blue' })
    expect(hits({ passiveb: red })[0]).toBe('a27')
    expect(hits({ passiveb: blue })[0]).toBe('a20')
  })

  it('count the first two combats of the turn', () => {
    const passiveb = when({
      type: 'first_combat_of_turn',
      who: 'unit',
      by: 'foe',
      count: 2,
    })
    const { engine, state } = battle({}, { passiveb }, [
      unit('b', 0, 2),
      unit('c', 2, 2),
    ])
    const dealt: (number | null)[] = []
    let current = state
    for (const id of ['a', 'b', 'c']) {
      const action = { ...fight, unit: id }
      dealt.push(engine.preview(current, action).defender.damage)
      current = engine.apply(current, action).state
    }
    expect(dealt).toEqual([27, 27, 20])
  })

  it('remember that a unit acted, for the turn', () => {
    const { engine, state } = battle({})
    const acted = (s: typeof state) => s.units[0]!.actedThisTurn
    const after = engine.apply(state, fight).state
    expect([acted(state), acted(after)]).toEqual([false, true])
    const own = engine.apply(after, { type: 'end_phase' }).state
    const next = engine.apply(own, { type: 'end_phase' }).state
    expect(acted(next)).toBe(false)
  })
})

it('changes X for the attack which triggers the Special', () => {
  const passiveb = passive({
    scope: 'combat',
    effects: [{ type: 'damage', value: 'X' }],
    variables: {
      X: {
        cases: [
          {
            value: { formula: 5 },
            if: { type: 'special_triggers', who: 'unit' },
          },
          { value: { formula: 1 } },
        ],
      },
    },
  })
  const nothing = special(1, [
    {
      if: { type: 'special_triggers', who: 'unit' },
      effects: [{ type: 'damage', value: 10, timing: 'special_triggers' }],
    },
  ])
  const { engine, state } = battle({ passiveb, special: nothing })
  const dealt = (cooldown: number) => {
    const copy = structuredClone(state)
    copy.units[0]!.cooldown = cooldown
    const f = engine.preview(copy, fight)
    return [f.sequence[0]!.damage, f.sequence[0]!.special]
  }
  expect(dealt(1)).toEqual([21, false])
  expect(dealt(0)).toEqual([35, true])
})

it('applies "+N damage" to a Special before combat when it says so', () => {
  const area = special(1, [
    {
      if: { type: 'special_triggers', who: 'unit' },
      effects: [{ type: 'special_aoe', percent: 100 }],
    },
  ])
  const lost = (more: object) => {
    const { engine, state } = battle({
      special: area,
      passiveb: combat({ type: 'damage', value: 7, ...more }),
    })
    state.units[0]!.cooldown = 0
    const f = engine.preview(state, fight)
    return f.defender.hpBefore - f.defender.hpAfter
  }
  expect(lost({ aoe: true }) - lost({})).toBe(7)
})

it('does not get the penalties of the moment it neutralizes', () => {
  const curse = passive(
    {
      timing: 'start_of_turn',
      effects: [
        {
          type: 'inflict',
          target: { who: 'foes', within: 3 },
          items: [
            { type: 'status', status: 'Panic' },
            { type: 'status', status: 'Guard' },
            { type: 'penalty', stats: ['atk', 'def'], value: 5 },
          ],
        },
      ],
    },
    'passivec',
  )
  const calm = passive({
    timing: 'start_of_phase',
    effects: [
      {
        type: 'neutralize',
        what: 'new_penalties',
        stats: ['atk'],
        statuses: ['Panic'],
      },
    ],
  })
  const { engine, state } = battle({ passiveb: calm }, { passivec: curse })
  const a = engine.apply(state, { type: 'end_phase' }).state.units[0]!
  expect(a.negativeStatuses).toEqual(['Guard'])
  expect([a.penalties.atk, a.penalties.def]).toEqual([0, 5])
})

describe('targets', () => {
  const grant = (target: object) =>
    passive(
      {
        timing: 'start_of_turn',
        effects: [
          {
            type: 'grant',
            target,
            items: [{ type: 'bonus', stats: ['atk'], value: 6 }],
          },
        ],
      },
      'passivec',
    )
  const helped = (target: object, others: UnitSetup[]) =>
    battle({ passivec: grant(target) }, {}, others)
      .state.units.filter((u) => u.bonuses.atk === 6)
      .map((u) => u.id)

  it('are the allies closest to a foe', () => {
    const others = [unit('near', 0, 2), unit('far', 0, 0)]
    expect(helped({ who: 'allies', closest_to_foes: true }, others)).toEqual([
      'near',
    ])
  })
  it('are the lowest allies on the map among those in the columns', () => {
    const others = [unit('out', 5, 0), unit('low', 2, 1), unit('high', 1, 4)]
    const bottom = { who: 'allies', columns: 3, closest_to: 'bottom_of_map' }
    expect(helped(bottom, others)).toEqual(['low'])
  })
  it('are chosen by a percentage of their HP', () => {
    const others = [unit('full', 0, 2), unit('hurt', 0, 0, {}, { hp: 40 })]
    const hp = { op: '≥', value: 50 }
    expect(helped({ who: 'allies', map: true, hp }, others)).toEqual(['full'])
  })
})

it('does not run a Style', () => {
  const styled = passive({
    style: 'Far Style',
    body: [{ scope: 'combat', effects: [{ type: 'damage', value: 7 }] }],
  })
  const { engine, state } = battle({ passiveb: styled })
  expect(engine.preview(state, fight).attacker.damage).toBe(20)
})
