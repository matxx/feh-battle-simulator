/**
 * TESTED IN GAME: what happens around the end of an action, in one battle.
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
  heroId: 'PID_ピアニー2味方',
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
})
