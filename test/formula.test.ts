/** Amounts as formulas, and the effects which came with them. */
import { describe, expect, it } from 'vitest'
import type { UnitSetup } from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

const sword = skill('f sword', { category: 'weapon', might: 10, range: 1 })
const brave = skill('f brave', { category: 'weapon', might: 10, range: 1 }, [
  {
    if: { type: 'initiates', who: 'unit' },
    effects: [{ type: 'attacks_twice', who: 'unit' }],
  },
])
let count = 0
const combat = (clause: object, notes = {}) =>
  skill(`f${count++}`, { category: 'passiveb' }, [
    { scope: 'combat', ...clause, ...notes },
  ])

/** `a` attacks `d`; both have 40/30/20/20. */
function preview(passiveb?: string, weapon = sword, spd = 30, foe = {}) {
  const { engine } = engineWith()
  const stats = { hp: 90, atk: 40, spd: 30, def: 20, res: 20 }
  const player: UnitSetup = {
    id: 'a',
    heroId: 'red',
    skills: { weapon, passiveb },
    stats: { ...stats, spd },
    position: { x: 0, y: 0 },
  }
  const { state } = engine.createBattle({
    player: [player],
    enemy: [
      {
        id: 'd',
        heroId: 'red',
        skills: { weapon: sword, ...foe },
        stats,
        position: { x: 0, y: 1 },
      },
    ],
  })
  return engine.preview(state, { type: 'attack', unit: 'a', target: 'd' })
}
const hits = (...args: Parameters<typeof preview>) =>
  preview(...args).sequence.map((s) => `${s.by}${s.damage}`)

describe('follow-up threshold', () => {
  const threshold = (more: object) =>
    combat({ effects: [{ type: 'follow_up_threshold', ...more }] })
  it('makes follow-ups easier for the unit, harder for the foe', () => {
    expect(hits(undefined, sword, 34)).toHaveLength(2)
    const easier = threshold({ who: 'unit', value: 3, negative: true })
    expect(hits(easier, sword, 32)).toHaveLength(3)
    const harder = threshold({ who: 'foe', value: 10 })
    expect(hits(harder, sword, 20)).toHaveLength(2)
  })
})

describe('Potent Follow', () => {
  const potent = combat({
    if: { type: 'potent_check', spd: 25 },
    effects: [{ type: 'potent_follow', percent: 40 }],
  })
  it('strikes once more, for a percentage of the damage', () => {
    expect(hits(potent)).toEqual(['a20', 'd20', 'a8'])
    expect(preview(potent).attacker).toMatchObject({ strikes: 1, potent: 40 })
  })
  it('comes after the normal follow-up', () => {
    expect(hits(potent, sword, 35)).toEqual(['a20', 'd20', 'a20', 'a8'])
  })
  it('is not doubled when the unit attacks twice', () => {
    expect(hits(potent, brave)).toEqual(['a20', 'a20', 'd20', 'a8'])
  })
  it('needs enough Spd', () => {
    expect(hits(potent, sword, 5)).not.toContain('a8')
  })
})

describe('damage reductions counted in attacks', () => {
  it('reduces the next attack only, and only when it has a limit', () => {
    const next = (more: object) =>
      combat({
        effects: [
          { type: 'damage_reduction', percent: 50, strikes: 'next', ...more },
        ],
      })
    const once = preview(undefined, sword, 40, {
      passiveb: next({ uses: 1, uses_per: 'combat' }),
    })
    expect(
      once.sequence.filter((s) => s.by === 'a').map((s) => s.damage),
    ).toEqual([10, 20])
    const free = preview(undefined, sword, 40, { passiveb: next({}) })
    expect(free.sequence[0]!.damage).toBe(20)
    expect(free.ignored).toHaveLength(1)
  })
})
