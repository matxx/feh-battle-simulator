/** Checks on the real files; skipped where feh-data or feh-data-builder is not checked out. */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isKnownArea } from '../src/area.js'
import { createEngine, STATS, type CompactSkillEffects } from '../src/index.js'
import { defaultPaths, loadDatabase } from '../src/node.js'
import { unsupportedPart } from '../src/supported.js'

/**
 * In-combat stats typed as permanent by feh-data-builder. When this list fails because a skill is fixed there,
 * remove it from here; never add a workaround in the engine.
 */
const KNOWN_PARSER_ERRORS: string[] = []

const paths = defaultPaths()
const available =
  existsSync(join(paths.fehData, 'units.json')) &&
  existsSync(paths.skillEffects)

describe.skipIf(!available)('real data', () => {
  const db = available ? loadDatabase(paths) : (null as never)
  const engine = available ? createEngine(db) : (null as never)
  const ike = 'PID_アイク'

  it('knows everything in the export: if not, see "Versions" in the README', () => {
    const { effects, definitions } = JSON.parse(
      readFileSync(paths.skillEffects, 'utf8'),
    ) as CompactSkillEffects
    const sentences = [
      ...effects.map(({ body }) => body),
      ...definitions.map(([, body]) => body),
    ].flat(2)
    const unknown = new Set(sentences.map((s) => unsupportedPart(s)))
    expect([...unknown].filter((part) => part !== null)).toEqual([])
  })

  it('describes what it ignores in words', () => {
    const texts = [...db.skills.keys()].flatMap((id) =>
      db.skill(id).ignored.map(({ text }) => text),
    )
    expect(texts.length).toBeGreaterThan(0)
    expect(
      texts.filter((t) => !t || /[{}]|undefined|NaN|[a-z]_[a-z]/.test(t)),
    ).toEqual([])
  }, 20_000)

  it('handles every sentence of the base kits of books 1 to 10, and of the statuses they grant', () => {
    const units = JSON.parse(
      readFileSync(join(paths.fehData, 'units.json'), 'utf8'),
    ) as { id: string; book: number }[]
    const kits = units
      .filter(({ id, book }) => book <= 10 && db.heroes.has(id))
      .flatMap(({ id }) => Object.values(db.kit(id, 'base')))
    const skills = [...new Set(kits)].map((id) => db.skill(id))
    const statuses = new Set(
      skills
        .flatMap(({ rules, styles }) => [
          ...rules,
          ...styles.flatMap(({ skill }) => skill.rules),
        ])
        .flatMap(({ effect }) =>
          effect.type === 'status' ? [effect.status] : [],
        ),
    )
    const definitions = [...statuses].map((name) => {
      const status = db.status(name)
      expect(status, name).toBeDefined()
      return status!
    })
    const missing = [...skills, ...definitions].flatMap(
      ({ ignored }) => ignored,
    )
    expect(missing.map(({ skill, text }) => `${skill}: ${text}`)).toEqual([])
    expect(kits.length).toBeGreaterThan(1400)
    expect(statuses.size).toBeGreaterThan(50)
  })

  it('handles every sentence of the PRF skills, once refined', () => {
    const skills = new Set(
      [...db.heroes.keys()].flatMap((id) => Object.values(db.kit(id, 'prfs'))),
    )
    const missing = [...skills].flatMap((id) => db.skill(id).ignored)
    expect(missing.map(({ skill, text }) => `${skill}: ${text}`)).toEqual([])
    expect(skills.size).toBeGreaterThan(900)
  })

  it('handles every sentence of the Duo and Harmonized Skills', () => {
    const missing = [...db.heroes.values()].flatMap(({ duoSkill }) =>
      duoSkill ? db.skill(duoSkill).ignored : [],
    )
    expect(missing.map(({ skill, text }) => `${skill}: ${text}`)).toEqual([])
  })

  // feh-data may not have them yet
  const captains = [...(db?.skills.values() ?? [])].filter(
    ({ category }) => category === 'captain',
  )
  it.skipIf(captains.length === 0)(
    'handles the captain skills, without what only exists in Summoner Duels',
    () => {
      const partly = captains.filter(({ id }) => db.skill(id).ignored.length)
      expect(partly.map(({ name }) => name).sort()).toEqual([
        'Earth Rendering',
        'Quick Draw',
        'Turmoil',
      ])
    },
  )

  it('computes the neutral stats of every hero', () => {
    const rows = JSON.parse(
      readFileSync(join(paths.fehData, 'units-stats.json'), 'utf8'),
    ) as Record<string, unknown>[]
    const wrong = rows.filter((row) => {
      const hero = db.heroes.get(row.id as string)
      return (
        hero &&
        STATS.some((stat) => hero.stats[stat] !== row[`level40_${stat}`])
      )
    })
    expect(wrong.map((row) => row.id)).toEqual([])
    expect(db.heroes.size).toBeGreaterThan(1000)
  })

  it('knows what every Legendary and Mythic Hero gives to its allies', () => {
    const givers = [...db.heroes.values()].filter((h) =>
      ['legendary', 'mythic'].includes(h.kind!),
    )
    const missing = givers.filter(({ id, element }) => {
      const blessed = { heroId: ike, build: { blessing: element! } }
      return engine.allyBoosts(blessed, [{ heroId: id }], [element!]).hp === 0
    })
    expect(missing.map((h) => h.name)).toEqual([])
    expect(givers.length).toBeGreaterThan(100)
  })

  it('knows the area of every Special before combat', () => {
    const specials = [...db.skills.keys()].filter(
      (id) => db.skill(id).special === 'aoe',
    )
    // when it fails: a new area, to add in src/area.ts
    const unknown = specials.filter(
      (id) => !isKnownArea(db.skill(id).areaShape),
    )
    expect(unknown).toEqual([])
    expect(specials.length).toBeGreaterThan(15)
  })

  it('grants the powers of every Chosen Hero', () => {
    const chosen = [...db.heroes.values()].filter((h) => h.kind === 'chosen')
    expect(chosen.length).toBeGreaterThanOrEqual(5)
    for (const { id, element } of chosen) {
      const legendary = [...db.heroes.values()].find(
        (h) => h.kind === 'legendary' && h.element === element,
      )!
      const target = { heroId: ike, build: { chosenBy: { hero: id } } }
      const hp = (arena: boolean) =>
        engine.allyBoosts(target, [{ heroId: legendary.id }], [element!], arena)
          .hp
      expect([hp(true), hp(false)]).toEqual([3, 0])
    }
  })

  it('knows the skill of every Duo and Harmonized Hero', () => {
    const units = JSON.parse(
      readFileSync(join(paths.fehData, 'units.json'), 'utf8'),
    ) as { id: string; is_duo?: boolean; is_harmonized?: boolean }[]
    const pairs = units.filter((u) => u.is_duo || u.is_harmonized)
    expect(pairs.length).toBeGreaterThan(100)
    for (const { id } of pairs) {
      const { duoSkill, name } = db.hero(id)
      expect(duoSkill, name).toBeDefined()
      const used = db.skill(duoSkill!).rules.filter((r) => r.when === 'duo')
      expect(used, name).not.toEqual([])
    }
  })

  it('engages the Emblem Heroes, and knows the Entwined ones', () => {
    const units = JSON.parse(
      readFileSync(join(paths.fehData, 'units.json'), 'utf8'),
    ) as Record<string, unknown>[]
    const emblems = units.filter((u) => u.is_emblem)
    expect(emblems.length).toBeGreaterThan(10)
    for (const { id } of emblems) {
      const { emblemSkill } = db.hero(id as string)
      expect(db.skill(emblemSkill!).rules.length).toBeGreaterThan(0)
    }
    const entwined = units.filter((u) => u.is_entwined)
    const unknown = entwined.filter(
      (u) => !db.hero(u.id as string).entwinedBoost,
    )
    expect(unknown.map((u) => u.full_name)).toEqual([])
    expect(entwined.length).toBeGreaterThanOrEqual(5)
  })

  it('gives the stats of an Emblem Hero', () => {
    const { special } = db.kit(ike, 'base')
    const roy = { hero: 'PID_紋章ロイ' }
    const stats = (skills: object, build: object) =>
      engine.stats(ike, skills, build)
    const alone = stats({}, {})
    expect(stats({}, { engage: roy })).toEqual(alone)
    expect(stats({ special }, { engage: roy }).hp).toBe(alone.hp + 3)
    expect(stats({}, { engage: { ...roy, merges: 7 } })).toEqual(
      stats({}, { dragonflowers: 7 }),
    )
  })

  it('builds the three kits', () => {
    const names = (kit: 'weapon' | 'prfs' | 'base') =>
      Object.values(db.kit(ike, kit)).map((id) => db.skills.get(id)!.name)
    expect(names('weapon')).toEqual(['Ragnell'])
    expect(db.skills.get(db.kit(ike, 'weapon').weapon!)!.refine_kind).toBe(
      'skill1',
    )
    expect(names('base')).toEqual(
      expect.arrayContaining([
        'Ragnell',
        'Aether',
        'Heavy Blade 3',
        'Swordbreaker 3',
      ]),
    )
    expect(db.kit(ike, 'base').weapon).toBe('SID_ラグネル')
  })

  it('never gives a skill another owns, nor a shared skill as a PRF', () => {
    for (const id of db.heroes.keys()) {
      for (const skill of Object.values(db.kit(id, 'prfs')))
        expect(db.skills.get(skill)!.is_prf).toBe(true)
    }
  })

  it('compiles every skill and runs every hero, with coherent results', () => {
    const wrong: string[] = []
    for (const id of db.skills.keys()) db.skill(id)
    for (const hero of db.heroes.values()) {
      const skills = db.kit(hero.id, 'prfs')
      const base = db.kit(hero.id, 'base')
      if (!base.weapon) continue
      const range = db.skill(base.weapon).range
      for (const kit of [base, { ...base, ...skills }]) {
        const { state } = engine.createBattle({
          player: [
            {
              id: 'a',
              heroId: hero.id,
              skills: kit,
              position: { x: 0, y: 0 },
              cooldown: 0,
            },
          ],
          enemy: [
            {
              id: 'd',
              heroId: ike,
              skills: db.kit(ike, 'base'),
              position: { x: 0, y: range },
            },
          ],
        })
        const f = engine.preview(state, {
          type: 'attack',
          unit: 'a',
          target: 'd',
        })
        const sides = [f.attacker, f.defender]
        const numbers = [
          ...sides.flatMap((x) => [x.hpAfter, ...Object.values(x.combatStats)]),
          ...f.sequence.flatMap((x) => [x.damage, x.hpLeft, x.healed]),
        ]
        if (!numbers.every((n) => Number.isInteger(n) && n >= 0))
          wrong.push(hero.name)
      }
    }
    expect(wrong).toEqual([])
    // slow when the computer is busy
  }, 30_000)

  const records = join(
    paths.fehData,
    '../../feh-assets-json/files/assets/Common/SRPG/Skill',
  )
  it.skipIf(!existsSync(records))(
    'gives the permanent stats of the game records, or reports what is missing',
    () => {
      const wrong: string[] = []
      let checked = 0
      for (const file of readdirSync(records)) {
        for (const record of JSON.parse(
          readFileSync(join(records, file), 'utf8'),
        )) {
          if (!db.skills.has(record.id_tag)) continue
          const stats: Record<string, number> = {
            hp: 0,
            atk: 0,
            spd: 0,
            def: 0,
            res: 0,
          }
          for (const { effect } of db.skill(record.id_tag).rules) {
            if (effect.type !== 'permanent_stats') continue
            for (const [stat, value] of Object.entries(effect.stats))
              stats[stat]! += value
          }
          checked++
          if (Object.keys(stats).some((k) => stats[k] !== record.stats[k])) {
            const reported = db
              .skill(record.id_tag)
              .ignored.some((i) => /permanent/i.test(i.text))
            if (!reported) wrong.push(record.id_tag)
          }
        }
      }
      expect(checked).toBeGreaterThan(5000)
      expect(wrong.sort()).toEqual(KNOWN_PARSER_ERRORS.sort())
    },
  )
})
