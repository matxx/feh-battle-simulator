/** The last details, with the skills of the game; skipped where feh-data or feh-skill-effects is not checked out. */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createEngine,
  type Action,
  type Stats,
  type UnitSetup,
} from '../src/index.js'
import { defaultPaths, loadDatabase } from '../src/node.js'

const paths = defaultPaths()
const available =
  existsSync(join(paths.fehData, 'units.json')) &&
  existsSync(paths.skillEffects)

describe.skipIf(!available)('last details', () => {
  const db = available ? loadDatabase(paths) : (null as never)
  const engine = available ? createEngine(db) : (null as never)

  const unit = (
    id: string,
    x: number,
    y: number,
    skills: string[] = [],
    stats: Partial<Stats> = {},
    more: Partial<UnitSetup> = {},
  ): UnitSetup => ({
    id,
    heroId: 'PID_アルフォンス',
    skills: {
      weapon: 'SID_鉄の剣',
      ...Object.fromEntries(skills.map((s) => [db.skill(s).slot, s])),
    },
    position: { x, y },
    stats: { hp: 60, atk: 50, spd: 30, def: 20, res: 20, ...stats },
    ...more,
  })
  const attack: Action = { type: 'attack', unit: 'a', target: 'foe' }
  const forecast = (player: UnitSetup, foe: UnitSetup) =>
    engine.preview(
      engine.createBattle({ player: [player], enemy: [foe] }).state,
      attack,
    )

  it('Foxkit Fang: 4 + 80% of the difference in Res, 12 at most', () => {
    const atk = (res: number) =>
      forecast(
        unit('a', 2, 3, ['SID_妖狐娘の爪牙2_一'], { res }),
        unit('foe', 2, 4),
      ).attacker.combatStats.atk - 50
    expect([20, 21, 25, 30, 45].map(atk)).toEqual([0, 4, 8, 12, 12])
  })

  it('Guardian Fang: 7 more damage at most', () => {
    const damage = (spd: number) =>
      forecast(
        unit('a', 2, 3, ['SID_新年の戦猫の爪牙2_一'], { spd }),
        unit('foe', 2, 4),
      ).attacker.damage!
    expect(damage(60)).toBe(damage(45))
    expect(damage(45) - damage(20)).toBe(7)
  })

  it("Bern's New Way heals the allies after their combat", () => {
    const hp = (skills: string[]) => {
      const { state } = engine.createBattle({
        player: [unit('a', 2, 3), unit('b', 2, 1, skills)],
        enemy: [unit('foe', 2, 4)],
      })
      return engine.apply(state, attack).state.units[0]!.hp
    }
    expect(hp(['SID_新たなるベルンの道'])).toBe(hp([]) + 7)
  })

  it('Life Unending saves once per map', () => {
    const rules = db.skill('SID_永遠を生きるもの').rules
    expect(rules.find((r) => r.effect.type === 'survive')?.oncePerMap).toBe(
      true,
    )
  })

  it('Spendthrift Bow: the cooldown stays under its maximum', () => {
    const archer = unit('a', 2, 2, ['SID_お大尽の弓', 'SID_月光'])
    const { state } = engine.createBattle({
      player: [archer],
      enemy: [unit('foe', 2, 4)],
    })
    const after = engine.apply(state, attack).state.units[0]!
    expect(after.cooldown).toBe(state.units[0]!.cooldown)
  })

  it("Baldr's Duo Skill makes the limited effects of the weapon available again", () => {
    const heroId = 'PID_比翼バルドル2'
    const { weapon } = db.kit(heroId, 'base')
    const duo = unit('duo', 0, 3, [], { hp: 2, spd: 1 }, { heroId })
    const run = () => {
      const { state } = engine.createBattle({
        player: [
          { ...duo, skills: { weapon } },
          unit('a', 2, 3, [], { hp: 2, spd: 1 }),
        ],
        enemy: [
          unit('x', 0, 5, ['SID_鉄の弓'], { atk: 99, spd: 1 }),
          unit('foe', 2, 4, [], { atk: 99, spd: 1 }),
        ],
      })
      const fought = [{ ...attack, unit: 'duo', target: 'x' }, attack].reduce(
        (s, action) => engine.apply(s, action as Action).state,
        state,
      )
      const limits = (s: typeof state) => [
        s.usedOnMap?.player?.length ?? 0,
        Object.keys(s.units[0]!.readyAt ?? {}).length,
      ]
      return [
        limits(fought),
        limits(engine.apply(fought, { type: 'duo', unit: 'duo' }).state),
      ]
    }
    expect(run()).toEqual([
      [1, 1],
      [0, 0],
    ])
  })
})
