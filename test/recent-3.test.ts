/** The effects read last in the skills of books 10 and 11. */
import { describe, expect, it } from 'vitest'
import type { UnitSetup } from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

const sword = skill('r sword', { category: 'weapon', might: 10, range: 1 })
const stats = { hp: 90, atk: 40, spd: 30, def: 20, res: 20 }
let count = 0
const register = (body: object[], raw: object = {}) =>
  skill(`r${count++}`, { category: 'passiveb', ...raw }, body)
const combat = (...effects: object[]) =>
  register([{ scope: 'combat', effects }])
const passive = (clause: object) => register([clause])
const at = (timing: string, ...effects: object[]) =>
  register([{ timing, effects }])
/** One which adds 5 damage. */
const boost = () =>
  special(1, {
    timing: 'special_triggers',
    effects: [{ type: 'damage', value: 5 }],
  })
const special = (cd: number, ...body: object[]) =>
  register(body, { category: 'special', cd })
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
interface Setup {
  own?: object
  foe?: object
  a?: object
  d?: object
  others?: UnitSetup[]
}

/** `a` attacks `d`, once checked that every skill was understood. */
function forecast({ own, foe, a, d, others = [] }: Setup) {
  const { engine } = engineWith()
  const { state } = engine.createBattle({
    player: [unit('a', 1, 1, own, a), ...others],
    enemy: [unit('d', 1, 2, foe, d)],
  })
  const result = engine.preview(state, fight)
  expect(result.ignored).toEqual([])
  return result
}
const hits = (setup: Setup) =>
  forecast(setup).sequence.map((s) => `${s.by}${s.damage}`)

describe('the attacks', () => {
  const fast = { stats: { ...stats, spd: 40 } }

  it('follow up at once when the foe is given Desperation', () => {
    const passiveb = combat({ type: 'foe_desperation' })
    expect(hits({ foe: { passiveb }, a: fast })).toEqual(['a20', 'a20', 'd20'])
    const stop = combat({ type: 'neutralize', what: 'foe_desperation' })
    const own = { passiveb: combat({ type: 'desperation' }) }
    expect(hits({ own, a: fast })).toEqual(['a20', 'a20', 'd20'])
    expect(hits({ own, a: fast, foe: { passiveb: stop } })).toEqual([
      'a20',
      'd20',
      'a20',
    ])
  })

  it('use another stat instead of Atk when the Special triggers', () => {
    const effect = { type: 'attack_with', stat: 'res', percent: 150 }
    const own = {
      special: boost(),
      passiveb: at('special_triggers', effect),
    }
    // 150% of 40, minus 20, and 5
    const a = { stats: { ...stats, res: 40 }, cooldown: 0 }
    expect(hits({ own, a })[0]).toBe('a45')
    expect(hits({ own, a: { ...a, cooldown: 1 } })[0]).toBe('a20')
  })

  it('lower Def or Res only when the Special triggers', () => {
    const own = {
      special: boost(),
      passiveb: at('special_triggers', { type: 'lower_def_res' }),
    }
    const d = { stats: { ...stats, res: 5 } }
    expect(hits({ own, d, a: { cooldown: 0 } })[0]).toBe('a40')
    expect(hits({ own, d, a: { cooldown: 1 } })[0]).toBe('a20')
  })

  it('count the current attack', () => {
    const formula = { product: [{ sum: [{ strikes: 'unit' }, 1] }, 5] }
    const own = {
      passiveb: combat({ type: 'damage', value: { expr: '', formula } }),
    }
    expect(hits({ own, a: fast })).toEqual(['a25', 'd20', 'a30'])
  })

  it('lose Triangle Adept, not the advantage', () => {
    const adept = passive({
      if: { type: 'triangle_advantage', who: 'unit' },
      scope: 'combat',
      effects: [{ type: 'stat_percent', stats: ['atk'], percent: 20 }],
    })
    const none = combat({ type: 'neutralize', what: 'triangle_adept' })
    const d = { heroId: 'green' }
    const plain = hits({ d })[0]
    expect(plain).toBe('a28')
    expect(hits({ d, own: { passiveb: adept } })[0]).toBe('a36')
    expect(
      hits({ d, own: { passiveb: adept }, foe: { passiveb: none } })[0],
    ).toBe(plain)
  })
})

describe('before the attacks', () => {
  it('a part of the max HP of the foe is lost', () => {
    const value = {
      expr: '',
      formula: { percent: 25, term: { max_hp: 'foe' } },
    }
    const passiveb = combat({
      type: 'precombat_damage',
      value,
      target: { who: 'foe' },
    })
    // 90 − 22 − 20
    expect(forecast({ own: { passiveb } }).defender.hpAfter).toBe(48)
    // never defeated by it
    const low = forecast({ own: { passiveb }, d: { hp: 5 } })
    expect(low.sequence[0]).toMatchObject({ by: 'a', hpLeft: 0 })
  })

  it('the cooldown goes down before each attack', () => {
    const each = {
      type: 'cooldown_count',
      value: -1,
      target: { who: 'unit' },
      before: "each of unit's attacks",
    }
    const own = {
      special: special(4, {
        timing: 'special_triggers',
        effects: [{ type: 'damage', value: 9 }],
      }),
      passiveb: combat(each),
    }
    // 2 − 1, then − 1 for the attack; the second one starts at 0
    const a = { ...{ stats: { ...stats, spd: 40 } }, cooldown: 3 }
    const strikes = forecast({ own, a }).sequence.filter((s) => s.by === 'a')
    expect(strikes.map((s) => s.special)).toEqual([false, true])
  })
})

describe('the damage reductions of a Special', () => {
  const shield = (uses: number) =>
    register(
      [
        {
          scope: 'combat',
          uses,
          uses_per: 'combat',
          effects: [
            {
              type: 'damage_reduction',
              percent: 50,
              from: "foe's attack",
              strikes: 'all',
            },
          ],
        },
      ],
      { category: 'special', cd: 4 },
    )

  it('can be triggered twice', () => {
    const passiveb = combat({ type: 'special_reduction_uses', times: 2 })
    const a = { stats: { ...stats, spd: 40 } }
    const foe = { special: shield(1) }
    const taken = (skills: object) =>
      hits({ a, foe: skills }).filter((h) => h.startsWith('a'))
    expect(taken(foe)).toEqual(['a10', 'a20'])
    expect(taken({ ...foe, passiveb })).toEqual(['a10', 'a10'])
  })
})

describe('Potent Follow', () => {
  const potent = { type: 'potent_follow', percent: 40 }
  const last = (...more: object[]) =>
    hits({ own: { passiveb: combat(potent, ...more) } }).at(-1)

  it('is raised to 100%', () => {
    expect(last()).toBe('a8')
    expect(last({ type: 'full_potent_follow' })).toBe('a20')
  })

  it('has its own damage', () => {
    const damage = { type: 'damage', value: 10, on: 'potent_follow' }
    const own = { passiveb: combat(potent, damage) }
    expect(hits({ own })).toEqual(['a20', 'd20', 'a12'])
  })
})

describe('at the start of the turn', () => {
  const grant = (value: number) => {
    const items = [{ stats: ['atk'], value, type: 'bonus' }]
    const effects = [{ type: 'grant', items, target: { who: 'unit' } }]
    return register([{ timing: 'start_of_turn', effects }], {
      category: 'passivea',
    })
  }
  const more = at('after_start_of_turn', {
    type: 'additional_bonus',
    value: 3,
    max: 10,
    target: { who: 'unit' },
  })
  const bonus = (value: number) => {
    const own = { passivea: grant(value), passiveb: more }
    const { engine } = engineWith()
    const { state } = engine.createBattle({
      player: [unit('a', 1, 1, own)],
      enemy: [unit('d', 1, 7)],
    })
    return state.units[0]!.bonuses
  }

  it('the bonuses already there grow, up to a limit', () => {
    expect(bonus(4)).toMatchObject({ atk: 7, spd: 0 })
    expect(bonus(9)).toMatchObject({ atk: 10 })
  })

  const status = (name: string) => ({
    type: 'inflict',
    items: [{ status: name, type: 'status' }],
    target: { who: 'foes', within: 9 },
  })

  it('a status which cannot be inflicted is not', () => {
    const feud = at('start_of_turn', status('Feud'), status('Gravity'))
    const immune = register([
      {
        effects: [
          {
            type: 'immune',
            statuses: ['Feud'],
            target: { who: 'allies', include: 'unit', rows: 3, columns: 3 },
          },
        ],
      },
    ])
    const { engine } = engineWith()
    const { state } = engine.createBattle({
      player: [unit('a', 1, 1, { passiveb: feud })],
      enemy: [
        unit('d', 1, 7, { passiveb: immune }),
        unit('near', 1, 6),
        unit('far', 5, 4),
      ],
    })
    const statuses = (id: string) =>
      state.units.find((u) => u.id === id)!.negativeStatuses
    expect(statuses('d')).toEqual(['Gravity'])
    expect(statuses('near')).toEqual(['Gravity'])
    expect(statuses('far')).toEqual(['Feud', 'Gravity'])
  })
})

describe('an action without combat', () => {
  it('gives another action, once per turn', () => {
    const passiveb = register([
      {
        timing: 'after_action_without_combat',
        uses: 1,
        uses_per: 'turn',
        effects: [{ type: 'another_action', target: { who: 'unit' } }],
      },
    ])
    const { engine } = engineWith()
    const { state } = engine.createBattle({
      player: [unit('a', 1, 1, { passiveb })],
      enemy: [unit('d', 1, 7)],
    })
    const move = (from: typeof state, x: number) =>
      engine.apply(from, { type: 'move', unit: 'a', to: { x, y: 1 } }).state
    const once = move(state, 2)
    expect(once.units[0]!.acted).toBe(false)
    expect(move(once, 3).units[0]!.acted).toBe(true)
  })
})
