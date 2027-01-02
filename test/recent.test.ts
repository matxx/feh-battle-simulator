/** Effects of the heroes of books 10 and 11. */
import { describe, expect, it } from 'vitest'
import type { UnitSetup } from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

const all = ['atk', 'spd', 'def', 'res']
const sword = skill('r sword', { category: 'weapon', might: 10, range: 1 })
const stats = { hp: 90, atk: 40, spd: 30, def: 20, res: 20 }
let count = 0
const passive = (clause: object, category = 'passiveb', glossary = {}) =>
  skill(`r${count++}`, { category: category as any }, [clause], '', glossary) // eslint-disable-line @typescript-eslint/no-explicit-any
const combat = (...effects: object[]) => passive({ scope: 'combat', effects })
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
function battle(own: object, foe: object, others: UnitSetup[] = []) {
  const { engine } = engineWith()
  const { state, events } = engine.createBattle({
    player: [unit('a', 0, 0, own), ...others],
    enemy: [unit('d', 0, 1, foe)],
  })
  return { engine, state, events }
}
const hits = (own: object, foe: object = {}) => {
  const { engine, state } = battle(own, foe)
  return engine.preview(state, fight).sequence.map((s) => `${s.by}${s.damage}`)
}

describe('damage of the attacks', () => {
  it('is raised on the unit which suffers more', () => {
    const exposed = combat({ type: 'damage_taken', value: 10, who: 'unit' })
    expect(hits({}, { passiveb: exposed })).toEqual(['a30', 'd20'])
  })
  it('is calculated at a percentage', () => {
    const scale = combat({ type: 'damage_scale', who: 'foe', percent: 80 })
    expect(hits({}, { passiveb: scale })).toEqual(['a16', 'd20'])
  })
  it('is capped, on the first attack only when it says so', () => {
    const cap = (more: object) =>
      combat({ type: 'damage_cap', value: 1, ...more })
    const fast = passive(
      { effects: [{ type: 'follow_up', who: 'unit' }] },
      'passivea',
    )
    expect(
      hits({ passivea: fast }, { passiveb: cap({ on: 'first' }) }),
    ).toEqual(['a1', 'd20', 'a20'])
    expect(hits({ passivea: fast }, { passiveb: cap({}) })).toEqual([
      'a1',
      'd20',
      'a1',
    ])
  })
})

it('neutralizes the reductions of the unit itself', () => {
  const reduce = combat({
    type: 'damage_reduction',
    percent: 50,
    strikes: 'all',
  })
  const none = passive(
    {
      scope: 'combat',
      effects: [
        { type: 'neutralize', what: 'unit_non_special_damage_reduction' },
      ],
    },
    'passivea',
  )
  expect(hits({}, { passiveb: reduce })[0]).toBe('a10')
  expect(hits({}, { passiveb: reduce, passivea: none })[0]).toBe('a20')
})

it('heals as combat begins', () => {
  const heal = combat({ type: 'precombat_heal', value: 30 })
  const { engine, state } = battle({}, { passiveb: heal })
  state.units.find((u) => u.id === 'd')!.hp = 40
  expect(engine.preview(state, fight).defender.hpAfter).toBe(50)
})

it('disables the skills of allies', () => {
  const aura = passive(
    {
      for: { who: 'allies', within: 2 },
      scope: 'combat',
      effects: [{ type: 'damage', value: 9 }],
    },
    'passivec',
  )
  const feud = combat({ type: 'disable_ally_skills' })
  const dealt = (own: object) => {
    const { engine, state } = battle(own, {}, [
      unit('b', 1, 0, { passivec: aura }),
    ])
    return engine.preview(state, fight).attacker.damage
  }
  expect(dealt({})).toBe(29)
  expect(dealt({ passiveb: feud })).toBe(20)
})

describe('statuses', () => {
  it('runs an effect granted in quotes', () => {
    const grant = passive({
      timing: 'start_of_turn',
      effects: [
        {
          type: 'grant',
          target: { who: 'unit' },
          items: [
            {
              type: 'effect',
              effect: 'Foe cannot counterattack',
              body: [{ effects: [{ type: 'prevent_counter', who: 'foe' }] }],
            },
          ],
        },
      ],
    })
    const { state } = battle({ passiveb: grant }, {})
    expect(state.units[0]!.positiveStatuses).toEqual([
      'Foe cannot counterattack',
    ])
    expect(hits({ passiveb: grant })).toEqual(['a20'])
  })

  const curse = passive({
    timing: 'start_of_turn',
    effects: [
      {
        type: 'inflict',
        target: { who: 'foes', within: 3 },
        items: [
          { type: 'status', status: 'Panic' },
          { type: 'penalty', stats: ['def'], value: 5 },
        ],
      },
    ],
  })
  // the bonus of d comes from its own skill, on its phase
  const bonuses = { atk: 6, spd: 0, def: 0, res: 0 }

  it('keeps Panic but not its effect with Null Panic', () => {
    const calm = passive({
      if: {
        type: 'status_active',
        who: 'unit',
        status: 'Panic',
        notes: [{ type: 'reminder', text: 'bonuses converted into penalties' }],
      },
      scope: 'turn',
      effects: [{ type: 'neutralize', what: 'panic' }],
    })
    const atk = (foe: object) => {
      const { engine, state } = battle({ passiveb: curse }, foe)
      const d = state.units.find((u) => u.id === 'd')!
      d.bonuses = bonuses
      expect(d.negativeStatuses).toEqual(['Panic'])
      const f = engine.preview(state, fight)
      expect(f.ignored).toEqual([])
      return f.defender.combatStats.atk
    }
    expect(atk({})).toBe(34)
    expect(atk({ passiveb: calm })).toBe(46)
  })

  it('reads the limit of a sentence on its last effect only', () => {
    const target = { who: 'foe' }
    const change = (value: unknown) => ({
      type: 'inflict',
      items: [{ type: 'stat_change', stats: ['def'], value }],
      target,
    })
    const left = {
      formula: {
        sum: [5, { product: [{ each: 'penalty', of: 'changed' }, -1] }],
      },
      min: 0,
    }
    const hex = passive({
      scope: 'combat',
      effects: [change(-5), change(left)],
      notes: [
        {
          type: 'reminder',
          text: 'min 0; calculates each stat penalty independently',
        },
      ],
    })
    const def = (penalty: number) => {
      const { engine, state } = battle({ passiveb: hex }, {})
      state.units.find((u) => u.id === 'd')!.penalties.def = penalty
      const f = engine.preview(state, fight)
      expect(f.ignored).toEqual([])
      return f.defender.combatStats.def
    }
    // -5, then the penalty is completed up to 5
    expect([def(0), def(3), def(7)]).toEqual([10, 10, 8])
  })

  it('removes penalties after the start-of-turn skills', () => {
    const cleanse = passive({
      timing: 'after_start_of_turn',
      effects: [{ type: 'neutralize', what: 'penalty_effects', who: 'unit' }],
    })
    const { engine, state } = battle({ passiveb: curse }, { passiveb: cleanse })
    const d = (s: typeof state) => {
      const { negativeStatuses, penalties } = s.units.find((u) => u.id === 'd')!
      return [negativeStatuses, penalties.def]
    }
    expect(d(state)).toEqual([['Panic'], 5])
    // at the start of its own phase
    const { state: after, events } = engine.apply(state, { type: 'end_phase' })
    expect(d(after)).toEqual([[], 0])
    const types = events.map(({ type }) => type)
    expect(types.slice(types.indexOf('after_start_of_turn'))).toEqual([
      'after_start_of_turn',
      'cleansed',
    ])
  })

  it('does not tell a second moment where nothing happens', () => {
    const { engine, state } = battle({ passiveb: curse }, {})
    const { events } = engine.apply(state, { type: 'end_phase' })
    expect(events.map(({ type }) => type)).not.toContain('after_start_of_turn')
  })
})

it('knows the first combat of the turn', () => {
  const once = passive({
    if: { type: 'first_combat_of_turn', who: 'unit', by: 'foe' },
    scope: 'combat',
    effects: [
      {
        type: 'grant',
        items: [{ type: 'stat_change', stats: all, value: 5 }],
        target: { who: 'unit' },
      },
    ],
  })
  const { engine, state } = battle({}, { passiveb: once }, [unit('b', 1, 1)])
  const second = { ...fight, unit: 'b' }
  expect(engine.preview(state, second).defender.combatStats.atk).toBe(45)
  const after = engine.apply(state, fight).state
  expect(engine.preview(after, second).defender.combatStats.atk).toBe(40)
})
