/** Aether Raids, with the skills of the game; skipped where feh-data or feh-data-builder is not checked out. */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createEngine,
  type Action,
  type BattleEvent,
  type BattleSetup,
  type BattleState,
  type RaidSetup,
  type RaidTrap,
  type UnitSetup,
} from '../src/index.js'
import { defaultPaths, loadDatabase } from '../src/node.js'

const paths = defaultPaths()
const available =
  existsSync(join(paths.fehData, 'units.json')) &&
  existsSync(paths.skillEffects)

describe.skipIf(!available)('Aether Raids', () => {
  const db = available ? loadDatabase(paths) : (null as never)
  const engine = available ? createEngine(db) : (null as never)

  const named = (name: string, refine = '') => {
    const found = [...db.skills.values()].find(
      (s) =>
        s.name === name &&
        s.id.startsWith('SID') &&
        (!refine || s.id.endsWith(refine)),
    )
    if (!found) throw new Error(`no skill ${name}`)
    return { [db.skill(found.id).slot]: found.id }
  }
  const unit = (
    id: string,
    x: number,
    y: number,
    skills: object = {},
    more: Partial<UnitSetup> = {},
  ): UnitSetup => ({
    id,
    heroId: 'PID_アルフォンス',
    skills: { ...named('Iron Sword'), ...skills },
    position: { x, y },
    stats: { hp: 60, atk: 50, spd: 30, def: 20, res: 20 },
    ...more,
  })
  const start = (
    player: UnitSetup[],
    enemy: UnitSetup[],
    aetherRaids?: RaidSetup,
    more: Partial<BattleSetup> = {},
  ) => engine.createBattle({ player, enemy, aetherRaids, ...more })
  const get = (state: BattleState, id: string) =>
    state.units.find((u) => u.id === id)!
  const kinds = (events: BattleEvent[]) => events.map((e) => e.type)
  const attack: Action = { type: 'attack', unit: 'a', target: 'foe' }
  const towers = (count: number): RaidSetup => ({
    structures: Array.from({ length: count }, (_, x) => ({
      name: 'Bolt Tower (D)',
      side: 'defense',
      at: { x, y: 7 },
    })),
  })

  describe('defensive structures', () => {
    const boost = (count: number | null) => {
      const raid = count === null ? undefined : towers(count)
      const player = [unit('a', 2, 3, named('AR-O Atk/Spd 3'))]
      const { state } = start(player, [unit('foe', 2, 4)], raid)
      return engine.preview(state, attack).attacker.combatStats.atk - 50
    }

    it('give fewer stats to the raiders when more of them stand', () => {
      expect([2, 3, 4, 5].map(boost)).toEqual([10, 7, 4, 1])
    })

    it('do nothing outside Aether Raids', () => {
      expect(boost(null)).toBe(0)
    })

    it('do not give the bonus of the other side', () => {
      const player = [unit('a', 2, 3, named('AR-D Atk/Def 3'))]
      const { state } = start(player, [unit('foe', 2, 4)], towers(5))
      expect(engine.preview(state, attack).attacker.combatStats.atk).toBe(50)
    })

    it('stop counting once a unit breaks them', () => {
      const raid = towers(3)
      const player = [unit('a', 0, 6, named('AR-O Atk/Spd 3'))]
      const { state } = start(player, [unit('foe', 1, 6)], raid)
      const hit: Action = { type: 'break', unit: 'a', at: { x: 0, y: 7 } }
      const after = engine.apply(state, hit).state
      expect(after.raid!.structures).toHaveLength(2)
      expect(after.map.terrain[7]![0]).toBe('plain')
    })

    it('are not broken by their own team, nor is the Fortress', () => {
      const raid: RaidSetup = {
        structures: [
          { name: 'Bolt Tower (O)', side: 'offense', at: { x: 1, y: 3 } },
          { name: 'Bolt Tower (D)', side: 'defense', at: { x: 3, y: 3 } },
          { name: 'Fortress (D)', side: 'defense', at: { x: 2, y: 4 } },
        ],
      }
      const { state } = start([unit('a', 2, 3)], [unit('foe', 5, 7)], raid)
      const near = engine
        .reach(state, 'a')
        .breaks.filter(({ from }) => from.some((p) => p.x === 2 && p.y === 3))
      expect(near.map(({ at }) => at)).toEqual([{ x: 3, y: 3 }])
    })
  })

  describe('structures destroyed by a skill', () => {
    const fence: RaidSetup = {
      structures: [
        { name: 'Safety Fence (O)', side: 'offense', at: { x: 3, y: 0 } },
      ],
    }
    const destroys = (
      skill: string,
      more: Partial<BattleSetup>,
      chaos = false,
    ) =>
      kinds(
        engine.apply(
          start(
            [unit('a', 2, 3)],
            [unit('foe', 2, 4), unit('owner', 5, 7, named(skill))],
            { ...fence, chaos },
            more,
          ).state,
          attack,
        ).events,
      ).includes('structure_destroyed')

    it('fall after the combat of an ally, in the right season', () => {
      expect(destroys('Justice Enforcer', { seasons: ['Dark'] })).toBe(true)
      expect(destroys('Justice Enforcer', { seasons: ['Light'] })).toBe(false)
      expect(destroys('Justice Enforcer', {}, true)).toBe(true)
      expect(destroys('Verity Keeper', {})).toBe(true)
    })

    it('fall even when the owner is defeated', () => {
      const foe = unit('foe', 2, 4, named('Verity Keeper'), {
        hp: 1,
        stats: { hp: 60, atk: 1, spd: 0, def: 0, res: 0 },
      })
      const { state } = start([unit('a', 2, 3)], [foe], fence)
      const { events } = engine.apply(state, attack)
      expect(kinds(events)).toContain('defeated')
      expect(kinds(events)).toContain('structure_destroyed')
    })

    it.each([
      ['Upheaval', 'Healing Tower (O)'],
      ['Upheaval+', 'Bolt Tower (O)'],
    ])('%s: by column, or the nearest one', (skill, name) => {
      const raid: RaidSetup = {
        structures: [
          { name: 'Fortress (O)', side: 'offense', at: { x: 3, y: 1 } },
          { name: 'Healing Tower (O)', side: 'offense', at: { x: 3, y: 0 } },
          { name: 'Bolt Tower (O)', side: 'offense', at: { x: 1, y: 3 } },
        ],
      }
      const foe = unit('foe', 3, 6, named(skill))
      const { state } = start([unit('a', 2, 2)], [foe], raid, {
        seasons: ['Anima'],
      })
      const { events } = engine.apply(state, { type: 'end_phase' })
      expect(
        events.flatMap((e) =>
          e.type === 'structure_destroyed' ? [e.name] : [],
        ),
      ).toEqual([name])
    })
  })

  describe('traps', () => {
    const at = { x: 2, y: 3 }
    const go: Action = { ...attack, to: at }
    const step = (trap: Omit<RaidTrap, 'at'>, skills: object = {}, hp = 60) => {
      const { state } = start(
        [unit('a', 2, 2, skills, { hp }), unit('ally', 1, 2)],
        [unit('foe', 2, 4)],
        { traps: [{ ...trap, at }] },
      )
      const { cancelledBy } = engine.preview(state, go)
      return { ...engine.apply(state, go), cancelledBy }
    }
    const result = (events: BattleEvent[]) =>
      events.flatMap((e) => (e.type === 'trap' ? [e.result] : []))

    it('Bolt Trap hurts both teams and cancels the attack', () => {
      const { state, events, cancelledBy } = step({ kind: 'Bolt' })
      expect(state.units.map((u) => u.hp)).toEqual([10, 10, 10])
      expect(get(state, 'a').acted).toBe(true)
      expect(kinds(events)).not.toContain('combat')
      expect(cancelledBy).toBe('Bolt Trap')
    })

    it('Bolt Trap leaves 1 HP, and depends on its level', () => {
      const { state } = step({ kind: 'Bolt', level: 2 }, {}, 15)
      expect(state.units.map((u) => u.hp)).toEqual([1, 40, 40])
    })

    it('Heavy Trap: Gravity up to some HP', () => {
      const gravity = (level: number) =>
        step({ kind: 'Heavy', level }).state.units.map((u) =>
          u.negativeStatuses.includes('Gravity'),
        )
      expect(gravity(5)).toEqual([true, true, true])
      expect(gravity(4)).toEqual([false, false, false])
    })

    it('Hex Trap only stops the raiders with few HP', () => {
      expect(result(step({ kind: 'Hex', level: 5 }).events)).toEqual([
        'triggered',
      ])
      const free = step({ kind: 'Hex', level: 4 })
      expect(result(free.events)).toEqual(['resisted'])
      expect(kinds(free.events)).toContain('combat')
      expect(free.state.raid!.traps[0]!.spent).toBe(true)
    })

    it('Disarm Trap: up to a level, and 10 HP less for Hex Trap', () => {
      const disarm = (name: string, trap: Omit<RaidTrap, 'at'>, hp = 60) =>
        result(step(trap, named(name), hp).events)[0]
      expect(disarm('Disarm Trap 1', { kind: 'Bolt', level: 1 })).toBe(
        'disarmed',
      )
      expect(disarm('Disarm Trap 1', { kind: 'Bolt', level: 2 })).toBe(
        'triggered',
      )
      expect(disarm('Disarm Trap 4', { kind: 'Hex' }, 56)).toBe('resisted')
      expect(disarm('Disarm Trap 4', { kind: 'Hex' }, 55)).toBe('triggered')
      expect(disarm('Disarm Trap 3', { kind: 'Hex' }, 56)).toBe('triggered')
    })

    it('a decoy does nothing', () => {
      const { events } = step({ kind: 'Bolt', decoy: true })
      expect(result(events)).toEqual(['decoy'])
      expect(kinds(events)).toContain('combat')
    })

    it('works once, and not for the defenders', () => {
      const { state } = start([unit('a', 0, 0)], [unit('foe', 2, 4)], {
        traps: [{ kind: 'Bolt', at }],
      })
      const enemy = engine.apply(state, { type: 'end_phase' }).state
      const move: Action = { type: 'move', unit: 'foe', to: at }
      expect(kinds(engine.apply(enemy, move).events)).not.toContain('trap')
      expect(step({ kind: 'Bolt' }).state.raid!.traps[0]!.spent).toBe(true)
    })

    it('does not end the action of an ally moved onto it', () => {
      const { state } = start(
        [unit('a', 2, 2, named('Reposition')), unit('ally', 2, 1)],
        [unit('foe', 5, 7)],
        { traps: [{ kind: 'Hex', at }] },
      )
      const use: Action = { type: 'assist', unit: 'a', target: 'ally' }
      const after = engine.apply(state, use).state
      expect(get(after, 'ally').position).toEqual(at)
      expect(get(after, 'ally').acted).toBe(false)
      expect(after.raid!.traps[0]!.spent).toBe(true)
    })

    it('ends Canto without another action', () => {
      const { state } = start([unit('a', 2, 2)], [unit('foe', 5, 7)], {
        traps: [{ kind: 'Hex', at }],
      })
      state.canto = { unit: 'a', to: [{ x: 2, y: 2 }, at] }
      get(state, 'a').acted = true
      const move: Action = { type: 'move', unit: 'a', to: at }
      const { state: after, events } = engine.apply(state, move)
      expect(kinds(events)).toEqual(['moved', 'trap'])
      expect(after.canto).toBeNull()
    })

    it('triggers after the movement of a combat', () => {
      const { state } = start(
        [unit('a', 2, 4, named('Hit and Run'))],
        [unit('foe', 2, 5)],
        { traps: [{ kind: 'Bolt', at }] },
      )
      const { state: after, events } = engine.apply(state, attack)
      expect(kinds(events)).toContain('combat')
      expect(result(events)).toEqual(['triggered'])
      expect(get(after, 'a').position).toEqual(at)
    })

    it("is what Prior's Tome looks for, whatever its state", () => {
      const reach = (traps: RaidTrap[]) => {
        const { state } = start(
          [unit('a', 0, 0), unit('b', 5, 5, named("Prior's Tome"))],
          [unit('foe', 0, 7)],
          { traps },
        )
        return engine
          .reach(state, 'a')
          .moves.some(({ to }) => to.x === 5 && to.y === 4)
      }
      expect(reach([{ kind: 'Bolt', at: { x: 5, y: 7 }, decoy: true }])).toBe(
        true,
      )
      expect(reach([{ kind: 'Bolt', at: { x: 0, y: 5 } }])).toBe(false)
    })
  })

  describe('the first turn of the raiders, for the defenders', () => {
    it('transforms a beast which meets its conditions', () => {
      const beast = [...db.heroes.keys()].find(
        (id) =>
          db.hero(id).weapon === 'Beast' &&
          db
            .skill(db.kit(id, 'base').weapon!)
            .rules.some(({ effect }) => effect.type === 'transform'),
      )!
      const foe = (skills: object) =>
        unit(
          'foe',
          2,
          6,
          { weapon: db.kit(beast, 'base').weapon, ...skills },
          { heroId: beast },
        )
      const transformed = (skills: object, raid?: RaidSetup) =>
        get(start([unit('a', 2, 1)], [foe(skills)], raid).state, 'foe')
          .transformed
      const fortune = named('Atk/Def Fortune')
      expect(transformed(fortune, {})).toBe(true)
      expect(transformed(fortune)).toBe(false)
      expect(transformed({}, {})).toBe(false)
    })

    it('applies the Divine Vein which else comes after its action', () => {
      const foe = unit('foe', 2, 5, named('Oath of Ostia'))
      const veins = (raid?: RaidSetup) =>
        start([unit('a', 2, 1)], [foe], raid).state.veins.length
      expect(veins()).toBe(0)
      expect(veins({})).toBe(13)
    })

    it('raises the bonuses, on this turn only', () => {
      const foe = unit('foe', 2, 5, named('Chosen Axe'))
      const later = (raid?: RaidSetup) => {
        let { state } = start([unit('a', 2, 1)], [foe], raid)
        const first = get(state, 'foe').bonuses
        for (const _ of [1, 2])
          state = engine.apply(state, { type: 'end_phase' }).state
        return [first, get(state, 'foe').bonuses].map(({ spd }) => spd)
      }
      const [raid, plain] = [later({}), later()]
      expect(raid[0]).toBe(plain[0]! + 3)
      expect(raid[1]).toBe(plain[1])
    })
  })

  it("adds a turn with Mila's Turnwheel in Light season", () => {
    const limit = (seasons: BattleSetup['seasons']) =>
      start(
        [unit('a', 2, 3, named("Mila's Turnwheel"))],
        [unit('foe', 2, 6)],
        {},
        { seasons },
      ).state.raid!.turnLimit
    expect([limit(['Light']), limit(['Astra'])]).toEqual([8, 7])
  })

  it('refuses a structure outside a plain space, or two on the same one', () => {
    const at = { x: 9, y: 0 }
    const place = (raid: RaidSetup) => () =>
      start([unit('a', 2, 3)], [unit('foe', 2, 6)], raid)
    expect(place({ traps: [{ kind: 'Hex', at }] })).toThrow('plain space')
    const trap: RaidTrap = { kind: 'Hex', at: { x: 0, y: 0 } }
    expect(place({ traps: [trap, trap] })).toThrow('same space')
  })
})
