/** What the structures of Aether Raids do; skipped where feh-data or feh-skill-effects is not checked out. */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createEngine,
  RAID_STRUCTURES,
  TRAP_LEVELS,
  type BattleSetup,
  type BattleState,
  type RaidSetup,
  type RaidStructure,
  type RaidTrap,
  type UnitSetup,
} from '../src/index.js'
import { defaultPaths, loadDatabase } from '../src/node.js'

const paths = defaultPaths()
const available =
  existsSync(join(paths.fehData, 'units.json')) &&
  existsSync(paths.skillEffects)

describe.skipIf(!available)('the structures of Aether Raids', () => {
  const db = available ? loadDatabase(paths) : (null as never)
  const engine = available ? createEngine(db) : (null as never)

  const byName = (name: string) => {
    const hero = [...db.heroes.values()].find((h) => h.name === name)
    if (!hero) throw new Error(`no hero ${name}`)
    return hero.id
  }
  const hero = (weapon: string, moveType = 'Infantry') =>
    [...db.heroes.values()].find(
      (h) => h.weapon === weapon && h.moveType === moveType && !h.element,
    )!.id
  const passive = (name: string) => {
    const { id } = [...db.skills.values()].find(
      (s) => s.name === name && s.id.startsWith('SID'),
    )!
    return { [db.skill(id).slot]: id }
  }
  const unit = (
    id: string,
    x: number,
    y: number,
    more: Partial<UnitSetup> = {},
  ): UnitSetup => ({
    id,
    heroId: hero('Sword'),
    skills: {},
    position: { x, y },
    stats: { hp: 60, atk: 40, spd: 30, def: 20, res: 20 },
    ...more,
  })
  /** `name` ends with (O) or (D), except the ones of the Duo Heroes. */
  const structure = (
    name: string,
    x: number,
    y: number,
    level?: number,
  ): RaidStructure => ({
    name,
    side: /\(O\)|Indulgence/.test(name) ? 'offense' : 'defense',
    at: { x, y },
    ...(level && { level }),
  })
  const start = (
    player: UnitSetup[],
    enemy: UnitSetup[],
    structures: RaidStructure[],
    raid: RaidSetup = {},
    more: Partial<BattleSetup> = {},
  ) =>
    engine.createBattle({
      player,
      enemy,
      aetherRaids: { structures, ...raid },
      ...more,
    }).state
  const endPhases = (state: BattleState, count: number) => {
    let result = {
      state,
      events: [] as ReturnType<typeof engine.apply>['events'],
    }
    for (let i = 0; i < count; i++)
      result = engine.apply(result.state, { type: 'end_phase' })
    return result
  }
  const get = (state: BattleState, id: string) =>
    state.units.find((u) => u.id === id)!
  const far = () => unit('foe', 5, 7)

  describe('Fortress', () => {
    const atk = (own: number, other?: number) => {
      const state = start(
        [unit('a', 0, 0, { stats: {} })],
        [far()],
        [
          structure('Fortress (O)', 2, 0, own),
          ...(other ? [structure('Fortress (D)', 2, 7, other)] : []),
        ],
      )
      const { atk, hp } = get(state, 'a').stats
      const plain = engine.stats(hero('Sword'), {})
      return [atk - plain.atk, hp - plain.hp]
    }

    it('gives 4 to each stat but HP for each level above the other one', () => {
      expect(atk(5, 3)).toEqual([8, 0])
      expect(atk(3, 5)).toEqual([0, 0])
    })

    it('gives nothing without the other one', () => {
      expect(atk(5)).toEqual([0, 0])
    })
  })

  describe('Bolt Tower', () => {
    it('strikes at the start of turn 3 only, in 3 columns', () => {
      const state = start(
        [unit('a', 0, 0), unit('b', 3, 0)],
        [unit('foe', 1, 7), unit('foe2', 4, 7)],
        [structure('Bolt Tower (O)', 1, 0, 3)],
      )
      expect(get(endPhases(state, 3).state, 'foe').hp).toBe(60)
      const { state: third, events } = endPhases(state, 4)
      expect(['a', 'foe', 'foe2'].map((id) => get(third, id).hp)).toEqual([
        60, 40, 60,
      ])
      expect(events).toContainEqual({
        type: 'hp_changed',
        unit: 'foe',
        by: 'Bolt Tower (O)',
        skillId: 'Bolt Tower (O)',
        from: 60,
        to: 40,
      })
      expect(get(endPhases(state, 6).state, 'foe').hp).toBe(40)
    })

    it('of the defenders strikes 3 rows away at most, and leaves 1 HP', () => {
      const state = start(
        [unit('a', 0, 3), unit('b', 1, 2)],
        [far()],
        [structure('Bolt Tower (D)', 1, 6)],
      )
      expect(get(endPhases(state, 4).state, 'a').hp).toBe(60)
      const { state: third } = endPhases(state, 5)
      expect([get(third, 'a').hp, get(third, 'b').hp]).toEqual([1, 60])
    })
  })

  it('Healing Tower heals its team in its area', () => {
    const hurt = { hp: 10 }
    const state = start(
      [unit('a', 0, 2, hurt), unit('b', 4, 3, hurt)],
      [unit('foe', 1, 5, hurt), unit('foe2', 5, 7, hurt)],
      [
        structure('Healing Tower (O)', 2, 0, 1),
        structure('Healing Tower (D)', 2, 6, 2),
      ],
    )
    expect(['a', 'b', 'foe'].map((id) => get(state, id).hp)).toEqual([
      20, 10, 10,
    ])
    const { state: next } = endPhases(state, 1)
    expect(['a', 'foe', 'foe2'].map((id) => get(next, id).hp)).toEqual([
      20, 25, 10,
    ])
  })

  it('Panic Manor and Tactics Room look at the HP and the weapon', () => {
    const archer = { heroId: hero('Bow') }
    const state = start(
      [unit('a', 0, 0)],
      [
        unit('low', 1, 7, { ...archer, hp: 45 }),
        unit('high', 2, 7, { ...archer, hp: 46 }),
        unit('sword', 1, 6, { hp: 45 }),
      ],
      [
        structure('Panic Manor (O)', 1, 0, 2),
        structure('Tactics Room (O)', 1, 1, 2),
      ],
    )
    expect(
      ['low', 'high', 'sword'].map((id) => get(state, id).negativeStatuses),
    ).toEqual([['Panic', 'Gravity'], [], ['Panic']])
  })

  it('a School lowers the stats of a movement type', () => {
    const state = start(
      [unit('a', 0, 0)],
      [
        unit('rider', 0, 7, { heroId: hero('Sword', 'Cavalry') }),
        unit('walker', 1, 7),
        unit('away', 5, 7, { heroId: hero('Sword', 'Cavalry') }),
      ],
      [structure('Cavalry School (O)', 1, 0, 4)],
    )
    const less = { atk: 5, spd: 5, def: 5, res: 5 }
    const none = { atk: 0, spd: 0, def: 0, res: 0 }
    expect(
      ['rider', 'walker', 'away'].map((id) => get(state, id).penalties),
    ).toEqual([less, none, none])
  })

  it('a Shrine lowers the stats of the foe with the highest total', () => {
    const strong = { stats: { hp: 60, atk: 50, spd: 30, def: 10, res: 10 } }
    const state = start(
      [unit('a', 0, 0)],
      [unit('strong', 0, 7, strong), unit('sturdy', 5, 7)],
      [
        structure('Bright Shrine (O)', 1, 0),
        structure('Dark Shrine (O)', 2, 0, 1),
      ],
    )
    expect(get(state, 'strong').penalties).toMatchObject({ atk: 16, def: 0 })
    expect(get(state, 'sturdy').penalties).toMatchObject({ atk: 0, def: 2 })
  })

  it('a skill which stops the penalties stops those of the structures', () => {
    const penalty = (skills: UnitSetup['skills']) =>
      get(
        start(
          [unit('a', 0, 0)],
          [unit('foe', 1, 7, { skills })],
          [structure('Bright Shrine (O)', 1, 0)],
        ),
        'foe',
      ).penalties.atk
    expect(penalty({})).toBe(16)
    expect(penalty({ weapon: 'SID_芽生えし心の竜石_一' })).toBe(0)
  })

  it('Catapult destroys the structures of its column, up to its level', () => {
    const state = start(
      [unit('a', 0, 0)],
      [far()],
      [
        structure('Catapult (O)', 1, 0, 5),
        structure('Bolt Tower (D)', 1, 7, 5),
        structure('Healing Tower (D)', 1, 6, 6),
        structure('Fortress (D)', 1, 5, 1),
        structure('Panic Manor (D)', 2, 7, 1),
      ],
    )
    expect(state.raid!.structures.map(({ name }) => name)).toEqual([
      'Catapult (O)',
      'Healing Tower (D)',
      'Fortress (D)',
      'Panic Manor (D)',
    ])
    expect(state.map.terrain[7]![1]).toBe('plain')
  })

  describe('Safety Fence', () => {
    const sword = () => ({ skills: passive('Iron Sword') })
    const acts = (
      raiders: UnitSetup[],
      { level = 2, phases = 1, others = [] as RaidStructure[] } = {},
    ) => {
      const { state } = endPhases(
        start(
          raiders,
          [unit('foe', 2, 4, sword())],
          [structure('Safety Fence (O)', 2, 0, level), ...others],
        ),
        phases,
      )
      return !get(state, 'foe').acted
    }

    it('ends the turn when nobody is in the danger area', () => {
      expect(acts([unit('a', 5, 0)])).toBe(false)
      expect(acts([unit('a', 5, 0), unit('b', 2, 3)])).toBe(true)
    })

    it('protects its two rows', () => {
      expect(acts([unit('a', 2, 1)])).toBe(false)
      expect(acts([unit('a', 2, 2)])).toBe(true)
    })

    it('stops after the turn of its level', () => {
      expect(acts([unit('a', 5, 0)], { level: 1, phases: 3 })).toBe(true)
      expect(acts([unit('a', 5, 0)], { phases: 3 })).toBe(false)
      expect(acts([unit('a', 5, 0)], { phases: 5 })).toBe(true)
    })

    it('does nothing once Catapult destroyed it', () => {
      const others = [structure('Catapult (D)', 2, 7)]
      expect(acts([unit('a', 5, 0)], { others })).toBe(true)
    })
  })

  describe('the structures of the Duo Heroes', () => {
    const duo = () =>
      [...db.heroes.values()].find(
        ({ duoSkill }) =>
          duoSkill &&
          db.skill(duoSkill).usableIf.length === 0 &&
          !db.skill(duoSkill).rules.some((r) => r.effect.type === 'reset_duo'),
      )!.id
    const ready = (state: BattleState) => engine.reach(state, 'a').duo

    it("Duo's Hindrance needs a Duo Hero in the defense", () => {
      const cage = [structure("Duo's Hindrance", 0, 7, 1)]
      const a = unit('a', 0, 0, { heroId: duo() })
      const guard = unit('guard', 5, 7, { heroId: duo() })
      expect(ready(start([a], [far()], cage))).toBe(true)
      const state = start([a], [guard], cage)
      expect(ready(state)).toBe(false)
      expect(() => engine.apply(state, { type: 'duo', unit: 'a' })).toThrow(
        "Duo's Hindrance",
      )
      // level 1: until turn 3
      expect(ready(endPhases(state, 4).state)).toBe(false)
      expect(ready(endPhases(state, 6).state)).toBe(true)
    })

    it("Duo's Indulgence gives a second use to the first skill", () => {
      const statue = [structure("Duo's Indulgence", 0, 7, 1)]
      const heroId = duo()
      const use = (state: BattleState, id: string) =>
        engine.apply(state, { type: 'duo', unit: id }).state
      const state = start(
        [unit('a', 0, 0, { heroId }), unit('b', 1, 0, { heroId })],
        [far()],
        statue,
      )
      const once = use(use(state, 'a'), 'b')
      expect(ready(once)).toBe(false)
      const { state: second } = endPhases(once, 2)
      expect(ready(second)).toBe(true)
      expect(engine.reach(second, 'b').duo).toBe(false)
      expect(ready(endPhases(use(second, 'a'), 2).state)).toBe(false)
      // too late
      expect(ready(endPhases(once, 6).state)).toBe(false)
    })
  })

  describe('Calling Circle', () => {
    const rune = (merges = 0) =>
      unit('rune', 5, 0, {
        heroId: byName('Rune: Source of Wisdom'),
        build: { merges },
      })
    const late = {
      id: 'late',
      heroId: hero('Sword'),
      skills: {},
      build: { blessing: 'Light' as const },
    }
    const circle = [structure('Calling Circle (O)', 1, 0)]
    const seasons = { seasons: ['Light' as const] }
    const raid = { reinforcements: { offense: late } }
    const begin = (
      more: UnitSetup[] = [],
      merges = 0,
      traps: RaidTrap[] = [],
    ) =>
      start(
        [rune(merges), ...more],
        [far()],
        circle,
        { ...raid, traps },
        seasons,
      )

    it('calls the hero at the start of turn 3', () => {
      const state = begin([], 2)
      expect(endPhases(state, 3).state.units).toHaveLength(2)
      const { state: third, events } = endPhases(state, 4)
      const at = { x: 1, y: 0 }
      expect(get(third, 'late').position).toEqual(at)
      expect(events).toContainEqual({ type: 'reinforcement', unit: 'late', at })
      // 2 merges: like 4 Dragonflowers, in addition to the ally boosts
      const total = ({ stats, allyBoosts }: BattleState['units'][number]) =>
        Object.values(stats).reduce((a, b) => a + b, 0) -
        Object.values(allyBoosts).reduce((a, b) => a + b, 0)
      const plain = engine.stats(late.heroId, {})
      expect(total(get(third, 'late'))).toBe(
        Object.values(plain).reduce((a, b) => a + b, 0) + 4,
      )
      expect(get(third, 'late').allyBoosts.hp).toBe(5)
    })

    it('gives two actions on this turn only', () => {
      const { state } = endPhases(begin(), 4)
      const move = (from: BattleState, x: number) =>
        engine.apply(from, { type: 'move', unit: 'late', to: { x, y: 0 } })
      const first = move(state, 2)
      expect(get(first.state, 'late').acted).toBe(false)
      const second = move(first.state, 3)
      expect(get(second.state, 'late').acted).toBe(true)
      const { state: next } = endPhases(state, 2)
      expect(get(move(next, 2).state, 'late').acted).toBe(true)
    })

    it('uses a free space nearby, without a trap', () => {
      const traps: RaidTrap[] = [
        { kind: 'Hex', at: { x: 0, y: 0 } },
        { kind: 'Bolt', at: { x: 1, y: 1 }, decoy: true },
      ]
      const { state } = endPhases(begin([unit('a', 1, 0)], 0, traps), 4)
      expect(get(state, 'late').position).toEqual({ x: 2, y: 0 })
    })

    it('refuses a hero which cannot come', () => {
      const place =
        (
          player: UnitSetup[],
          structures: RaidStructure[],
          more: RaidSetup = raid,
        ) =>
        () =>
          start(player, [far()], structures, more, seasons)
      expect(place([rune()], [])).toThrow('Calling Circle')
      expect(place([unit('a', 0, 0)], circle)).toThrow('Mythic Hero')
      expect(place([rune()], circle, { ...raid, chaos: true })).toThrow('Chaos')
      const { build: _build, ...plain } = late
      expect(
        place([rune()], circle, { reinforcements: { offense: plain } }),
      ).toThrow('in this season')
    })
  })

  it('refuses a level which does not exist', () => {
    expect(() =>
      start([unit('a', 0, 0)], [far()], [structure('Fortress (D)', 0, 7, 6)]),
    ).toThrow('no level 6')
  })

  it('accepts every structure and trap of the lists, at their highest level only', () => {
    const players = [unit('a', 0, 0)]
    const foes = [unit('b', 5, 7)]
    for (const { levels, ...listed } of RAID_STRUCTURES) {
      const at = { x: 3, y: 3 }
      const place = (level: number) =>
        start(players, foes, [{ ...listed, at, level }])
      expect(place(levels).raid!.structures).toHaveLength(1)
      if (levels > 1) expect(() => place(levels + 1)).toThrow(listed.name)
    }
    for (const kind of ['Bolt', 'Heavy', 'Hex'] as const) {
      const place = (level: number) =>
        start(players, foes, [], {
          traps: [{ kind, level, at: { x: 3, y: 3 } }],
        })
      expect(place(TRAP_LEVELS[kind]).raid!.traps).toHaveLength(1)
      expect(() => place(TRAP_LEVELS[kind] + 1)).toThrow('level')
    }
  })
})
