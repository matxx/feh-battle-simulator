/**
 * TESTED IN GAME: what happens around the actions of the units, in two battles.
 *
 * Played on 2027-01-01 on a test of Aether Raids defenses. Everything expected here was seen in the game. When this file
 * fails, the simulator is wrong, not the expectations. The units start each test where they stood on its turn.
 *
 * Skipped where feh-data or feh-data-builder is not checked out.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createEngine,
  type BattleMap,
  type Position,
  type Terrain,
  type UnitSetup,
} from '../../src/index.js'
import { defaultPaths, loadDatabase } from '../../src/node.js'

const paths = defaultPaths()
const available =
  existsSync(join(paths.fehData, 'units.json')) &&
  existsSync(paths.skillEffects)

const engine = available ? createEngine(loadDatabase(paths)) : null!

type Hero = Omit<UnitSetup, 'position'>

const GATEKEEPER: Hero = {
  id: 'Gatekeeper',
  heroId: 'PID_冬祭門番',
  skills: { weapon: 'SID_ロック', passiveb: 'SID_お疲れ様です！' },
}
const BOUCHERON: Hero = {
  id: 'Boucheron',
  heroId: 'PID_ブシュロン',
  skills: { weapon: 'SID_枷の斧＋' },
}
const BYLETH: Hero = {
  id: 'Byleth',
  heroId: 'PID_紋章ベレト',
  build: { merges: 4 },
  skills: { weapon: 'SID_ライト', assist: 'SID_引き戻し・歩法' },
}
// her other skills do nothing here
const PEONY: Hero = {
  id: 'Peony',
  heroId: 'PID_神階ピアニー',
  skills: { assist: 'SID_引き戻し' },
}
const FAYE: Hero = {
  id: 'Faye',
  heroId: 'PID_エフィ',
  build: { boon: 'spd', bane: 'atk' },
  skills: {},
}
const DAGR: Hero = {
  id: 'Dagr',
  heroId: 'PID_ダグ2味方',
  build: { merges: 1 },
  skills: { passivec: 'SID_再移動制限3' },
}

const LENA: Hero = {
  id: 'Lena',
  heroId: 'PID_闇レナ',
  build: { boon: 'hp', bane: 'res' },
  skills: { assist: 'SID_マジックシールド＋' },
}
const DWYER: Hero = {
  id: 'Dwyer',
  heroId: 'PID_ディーア',
  build: { boon: 'res', bane: 'def' },
  skills: { weapon: 'SID_エイド＋' },
}
const EST: Hero = {
  id: 'Est',
  heroId: 'PID_春祭エスト',
  build: { boon: 'def', bane: 'hp' },
  skills: { weapon: 'SID_サンダー', passivea: 'SID_獅子奮迅3' },
}
const FIORA: Hero = {
  id: 'Fiora',
  heroId: 'PID_フィオーラ',
  build: { boon: 'res', bane: 'atk', merges: 1 },
  skills: { weapon: 'SID_鉄の槍', passivea: 'SID_獅子奮迅3' },
}
const CLAIR: Hero = {
  id: 'Clair',
  heroId: 'PID_クレア',
  build: { boon: 'spd', bane: 'atk', merges: 1, resplendent: true },
  skills: { weapon: 'SID_銀の槍＋', passiveb: 'SID_一撃離脱' },
}
const DORCAS: Hero = {
  id: 'Dorcas',
  heroId: 'PID_ドルカス',
  build: { boon: 'def', bane: 'atk' },
  skills: { passivea: 'SID_鬼神の構え3' },
}

/** The structures are walls here: nobody goes near them. */
const TERRAIN: Record<string, Terrain> = {
  '.': 'plain',
  T: 'trench',
  F: 'forest',
  W: 'wall',
}
const map = (): BattleMap => ({
  width: 6,
  height: 8,
  terrain: [
    '......',
    '......',
    '...TT.',
    '..WW..',
    '.TFW..',
    '......',
    '......',
    'WWWW.W',
  ].map((row) => [...row].map((c) => TERRAIN[c]!)),
})

const at = (hero: Hero, x: number, y: number): UnitSetup => ({
  ...hero,
  position: { x, y },
})
const keys = (spaces: Position[]) =>
  spaces.map(({ x, y }) => `${x},${y}`).sort()

describe.skipIf(!available)('TESTED IN GAME: the end of actions', () => {
  it('keeps infantry out of the forest with 1 space of Canto', () => {
    const { state } = engine.createBattle({
      map: map(),
      player: [
        at(GATEKEEPER, 1, 5),
        at(BOUCHERON, 2, 6),
        at(BYLETH, 3, 6),
        at(PEONY, 4, 6),
      ],
      enemy: [at(FAYE, 0, 1), at(DAGR, 5, 1)],
    })
    const after = engine.apply(state, {
      type: 'assist',
      unit: 'Byleth',
      target: 'Gatekeeper',
      to: { x: 2, y: 5 },
    }).state
    expect(after.units[0]!.position).toEqual({ x: 3, y: 5 })
    // the forest is at 2,4
    expect(keys(after.canto!.to)).toEqual(['1,5', '2,5'])
  })

  it('triggers "after unit acts" before the action of Share Spoils+', () => {
    const { state } = engine.createBattle({
      map: map(),
      player: [
        at(GATEKEEPER, 0, 6),
        at(BOUCHERON, 0, 4),
        at(BYLETH, 3, 6),
        at(PEONY, 4, 6),
      ],
      enemy: [at(FAYE, 0, 1), at(DAGR, 5, 1)],
    })
    const [faye, dagr] = state.units.slice(4)
    expect(faye!.negativeStatuses).toHaveLength(3)
    expect(faye!.penalties).toMatchObject({ spd: 7, def: 7 })
    expect(dagr!.negativeStatuses).toEqual([])
    const attack = {
      type: 'attack',
      unit: 'Boucheron',
      target: 'Faye',
      to: { x: 0, y: 2 },
    } as const
    expect(engine.preview(state, attack).attacker).toMatchObject({
      damage: 79,
      strikes: 2,
    })
    const after = engine.apply(state, attack).state
    expect(after.units[1]!.acted).toBe(false)
    expect(after.units[5]!.penalties).toMatchObject({ spd: 7, def: 7 })
    expect(after.units[5]!.negativeStatuses).toHaveLength(2)
  })

  it('ends Canto Control with the action in which Canto triggers', () => {
    const { state } = engine.createBattle({
      map: map(),
      player: [
        at(GATEKEEPER, 0, 6),
        at(BOUCHERON, 0, 2),
        at(BYLETH, 4, 5),
        at(PEONY, 5, 5),
      ],
      enemy: [at(DAGR, 5, 1)],
    })
    const { state: after, events } = engine.apply(state, {
      type: 'assist',
      unit: 'Byleth',
      target: 'Peony',
      to: { x: 5, y: 4 },
    })
    expect(after.canto).toBeNull()
    expect(events).toContainEqual(
      expect.objectContaining({ unit: 'Byleth', status: 'Canto Control' }),
    )
    expect(after.units[2]).toMatchObject({ acted: true, negativeStatuses: [] })
  })

  it('gives the other action of Magic Shield+ on the turns 2 and 4', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [at(DWYER, 1, 6), at(LENA, 2, 6)],
      enemy: [at(DORCAS, 0, 1), at(FAYE, 5, 1)],
    })
    const turns: number[] = []
    while (state.turn <= 5) {
      const { turn } = state
      state = engine.apply(state, {
        type: 'assist',
        unit: 'Lena',
        target: 'Dwyer',
      }).state
      if (!state.units[1]!.acted) turns.push(turn)
      state = engine.apply(state, { type: 'end_phase' }).state
      state = engine.apply(state, { type: 'end_phase' }).state
    }
    expect(turns).toEqual([2, 4])
  })

  it('moves after a victory, and heals two allies equally damaged', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        at(EST, 0, 4),
        at(FIORA, 5, 4),
        at(CLAIR, 4, 3),
        at(DWYER, 1, 6),
        at(LENA, 2, 6),
      ],
      enemy: [at(DORCAS, 0, 1), at(FAYE, 5, 1)],
    })
    const hp = () => state.units.map((u) => u.hp)
    const fight = (unit: string, target: string, x: number, y: number) => {
      const action = { type: 'attack', unit, target, to: { x, y } } as const
      const { attacker } = engine.preview(state, action)
      state = engine.apply(state, action).state
      return [attacker.damage, attacker.strikes]
    }
    expect(hp()).toEqual([35, 39, 40, 40, 48, 45, 42])
    expect(fight('Est', 'Dorcas', 0, 3)).toEqual([12, 2])
    expect(fight('Fiora', 'Faye', 5, 2)).toEqual([15, 2])
    expect(fight('Clair', 'Faye', 4, 1)).toEqual([17, 2])
    expect(hp()).toEqual([29, 33, 40, 40, 48, 21, 0])
    // Hit and Run
    expect(state.units[2]!.position).toEqual({ x: 3, y: 1 })
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    expect(hp()).toEqual([35, 39, 40, 40, 48, 21, 0])
  })
})
