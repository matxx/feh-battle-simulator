/** The maps of the game; skipped where feh-data or feh-data-builder is not checked out. */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createEngine,
  readGameMap,
  type GameMapRow,
  type UnitSetup,
} from '../src/index.js'
import { defaultPaths, loadDatabase } from '../src/node.js'

const paths = defaultPaths()
const file = join(dirname(paths.skillEffects), 'maps.json')
const available =
  existsSync(join(paths.fehData, 'units.json')) && existsSync(file)

describe.skipIf(!available)('maps of the game', () => {
  const db = available ? loadDatabase(paths) : (null as never)
  const engine = available ? createEngine(db) : (null as never)
  const { maps } = (
    available ? JSON.parse(readFileSync(file, 'utf8')) : {}
  ) as { maps: Record<string, GameMapRow> }

  const described = ({ heroId, skills, position, baseStats }: UnitSetup) => [
    db.hero(heroId).name,
    `${position.x},${position.y}`,
    Object.values(engine.stats(heroId, skills, {}, baseStats)).join('/'),
    Object.values(skills)
      .map((id) => db.skill(id).name)
      .join(', '),
  ]

  // the numbers and the names are those of in-game/skill-studies/338.test.ts, read in the game
  it('gives the units of Skill Studies 338', () => {
    const { player, enemy, reinforcements, starts, leftOut } = readGameMap(
      maps.PB338!,
    )
    expect([player.length, enemy.length, reinforcements.length]).toEqual([
      2, 10, 7,
    ])
    expect(reinforcements.every(({ turn }) => turn === 2)).toBe(true)
    expect([starts, leftOut]).toEqual([[], 0])
    expect(enemy[0]!.baseStats).toEqual({
      hp: 75,
      atk: 55,
      spd: 49,
      def: 35,
      res: 30,
    })
    expect(described(enemy[0]!)).toEqual([
      'Red Bow',
      '3,6',
      expect.any(String),
      "Bow of Love+, Hunter's Volley, Rise Above 4, Vantage 3, Preempt: Ploy, Atk/Spd Prime 3",
    ])
    expect(Object.keys(enemy[0]!.skills).at(-1)).toBe('sacredseal')
  })

  it('adds what a refine for stats gives', () => {
    const skills = { weapon: 'SID_キャンセルの剣＋_DEF' }
    const baseStats = { hp: 40, atk: 30, spd: 30, def: 30, res: 20 }
    expect(engine.stats('EID_ソードファイター', skills, {}, baseStats)).toEqual(
      {
        hp: 45,
        atk: 44,
        spd: 30,
        def: 34,
        res: 20,
      },
    )
  })

  it('needs the stats of a generic enemy, and never proposes one', () => {
    expect(() => engine.stats('EID_ソードファイター', {})).toThrow(
      'Sword Fighter has no stats',
    )
    expect(db.search('Sword Fighter')).toEqual([])
  })

  it('leaves out what comes on a condition', () => {
    const row = maps.PB338!
    const units = [
      { ...row.units.at(-1)!, turn: undefined, conditional: true },
      { ...row.units.at(-1)!, ally: true },
    ]
    const read = readGameMap({ ...row, units })
    expect([read.leftOut, read.reinforcements, read.enemy]).toEqual([2, [], []])
  })
})
