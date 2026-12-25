/** The battle as a reducer: `apply(state, action)` returns a new state and what happened. */
import { clamp, resolveCombat } from './combat.js'
import type { Rule, When } from './compile.js'
import type { Database } from './data.js'
import {
  COMBAT_STATS,
  SLOTS,
  STATS,
  type Action,
  type ActionResult,
  type BattleEvent,
  type BattleSetup,
  type BattleState,
  type CombatForecast,
  type CombatStats,
  type Position,
  type Reach,
  type BattleMap,
  type SkillSet,
  type Stats,
  type Team,
  type UnitSetup,
  type UnitState,
  type VeinSpace,
} from './types.js'
import { percentOf } from './values.js'
import { Movement, type MoveMade } from './movement.js'
import { isOnMap, spacesOf, TERRAINS, terrainAt } from './terrain.js'
import { distance, World, type CombatView } from './world.js'

/** Damage outside combat which does not come from a skill of the moment. */
interface Hurt {
  unit: UnitState
  value: number
  by: string
  skillId: string
}

export class IllegalActionError extends Error {}

export interface Engine {
  /** The state at the start of turn 1, after the start-of-turn effects. */
  createBattle(setup: BattleSetup): ActionResult
  /** The forecast of an attack; changes nothing. */
  preview(
    state: BattleState,
    action: Extract<Action, { type: 'attack' }>,
  ): CombatForecast
  /** Where a unit can go and what it can attack from there, even when it is not its phase. */
  reach(state: BattleState, unit: string): Reach
  /** Never changes the given state. */
  apply(state: BattleState, action: Action): ActionResult
  /** The stats of a hero with these skills, as on its status page. */
  stats(heroId: string, skills: SkillSet): Stats
}

export function createEngine(db: Database): Engine {
  const other = (team: Team): Team => (team === 'player' ? 'enemy' : 'player')
  const zero = (): CombatStats => ({ atk: 0, spd: 0, def: 0, res: 0 })
  const world = (state: BattleState) =>
    new World(db, state.units, state.turn, state.map, state.veins)
  const movement = (state: BattleState) => new Movement(world(state), state.map)

  function stats(heroId: string, skills: SkillSet): Stats {
    const result = { ...db.hero(heroId).stats }
    for (const id of Object.values(skills)) {
      const skill = db.skill(id)
      if (skill.slot === 'weapon') result.atk += skill.might
      for (const { effect } of skill.rules) {
        if (effect.type !== 'permanent_stats') continue
        for (const stat of STATS) result[stat] += effect.stats[stat] ?? 0
      }
    }
    return result
  }

  function createUnit(setup: UnitSetup, team: Team, index: number): UnitState {
    const skills: SkillSet = {}
    for (const slot of SLOTS) {
      const id = setup.skills[slot]
      if (!id) continue
      const category = db.skill(id).slot
      if (category !== slot)
        throw new IllegalActionError(`${id} is a ${category}, not a ${slot}`)
      skills[slot] = id
    }
    const unit: UnitState = {
      id: setup.id ?? `${team}-${index + 1}`,
      team,
      heroId: setup.heroId,
      name: db.hero(setup.heroId).name,
      skills,
      position: { ...setup.position },
      stats: { ...stats(setup.heroId, skills), ...setup.stats },
      hp: 0,
      cooldown: null,
      bonuses: zero(),
      penalties: zero(),
      positiveStatuses: [],
      negativeStatuses: [],
      greatTalent: zero(),
      transformed: false,
      acted: false,
      combats: { own: 0, foe: 0 },
      cantoUsed: false,
    }
    unit.hp = clamp(setup.hp ?? unit.stats.hp, 1, unit.stats.hp)
    if (skills.special) {
      const max = new World(db, [unit], 1).maxCooldown(unit)
      unit.cooldown = clamp(setup.cooldown ?? max, 0, max)
    }
    return unit
  }

  function createMap(map: BattleMap | undefined): BattleMap {
    if (!map) {
      const row = () => Array.from({ length: 6 }, () => 'plain' as const)
      return { width: 6, height: 8, terrain: Array.from({ length: 8 }, row) }
    }
    const { width, height, terrain } = map
    if (
      terrain.length !== height ||
      terrain.some((r) => r.length !== width || r.some((t) => !TERRAINS[t]))
    )
      throw new IllegalActionError('the terrain does not match the map')
    return structuredClone({ width, height, terrain })
  }

  function createBattle(setup: BattleSetup): ActionResult {
    const state: BattleState = {
      schema: 1,
      map: createMap(setup.map),
      veins: [],
      turn: 1,
      phase: 'player',
      units: [
        ...setup.player.map((u, i) => createUnit(u, 'player', i)),
        ...setup.enemy.map((u, i) => createUnit(u, 'enemy', i)),
      ],
      canto: null,
    }
    if (new Set(state.units.map((u) => u.id)).size !== state.units.length)
      throw new IllegalActionError('two units have the same id')
    for (const unit of state.units) checkSpace(state, unit, unit.position)
    const events: BattleEvent[] = []
    startPhase(state, events)
    return { state, events }
  }

  function startPhase(state: BattleState, events: BattleEvent[]) {
    events.push({ type: 'phase_started', turn: state.turn, phase: state.phase })
    for (const unit of state.units) {
      if (state.phase === 'player') unit.combats = { own: 0, foe: 0 }
      if (unit.team !== state.phase) continue
      unit.acted = false
      unit.cantoUsed = false
      unit.bonuses = zero()
      unit.positiveStatuses = []
    }
    for (const vein of state.veins) if (vein.team === state.phase) vein.turns--
    state.veins = state.veins.filter((v) => v.turns > 0)
    const run = (own: When[], foe: When[], hurt?: Hurt[]) =>
      runMoment(
        state,
        events,
        state.units.flatMap((unit) =>
          (unit.team === state.phase ? own : foe).map((when) => ({
            unit,
            when,
          })),
        ),
        undefined,
        hurt,
      )
    run(
      ['turn_start', 'phase_start'],
      ['phase_start', 'foe_phase_start'],
      veinDamage(state),
    )
    run(
      ['turn_start_late', 'phase_start_late'],
      ['phase_start_late', 'foe_phase_start_late'],
    )
  }

  /** Divine Veins which hurt the foes standing on them at the start of their phase. */
  function veinDamage(state: BattleState): Hurt[] {
    const w = world(state)
    return w.living
      .filter((unit) => unit.team === state.phase)
      .flatMap((unit) =>
        (w.veinOn(unit, 'foes')?.rules ?? []).flatMap(
          ({ effect, when, skillId }) =>
            effect.type === 'hurt' && when === 'foe_phase_start'
              ? {
                  unit,
                  value: w.value(effect.value, unit),
                  by: w.veinAt(unit.position)!.by,
                  skillId,
                }
              : [],
        ),
      )
  }

  /** Run the effects of a moment outside combat. All are decided on the state before any of them applies. */
  function runMoment(
    state: BattleState,
    events: BattleEvent[],
    moments: { unit: UnitState; when: When; foe?: UnitState }[],
    combat?: CombatView,
    hurt: Hurt[] = [],
  ) {
    const w = world(state)
    const apply: (() => void)[] = []
    const veins: VeinSpace[] = []
    /** Healing and damage of the moment are added up; damage alone never defeats a unit. */
    const hp = new Map<
      UnitState,
      { delta: number; by: string; skillId: string }
    >()

    for (const { unit, value, by, skillId } of hurt)
      hp.set(unit, { delta: -value, by, skillId })

    type Turn = { unit: UnitState; when: When; foe?: UnitState; rules: Rule[] }
    const turns = moments.flatMap(({ unit, when, foe }): Turn[] => {
      if (foe) return [{ unit, foe, when, rules: w.combatRules(unit, foe) }]
      const rules = w.rules(unit).filter((r) => r.when === when)
      return [
        { unit, foe, when, rules: rules.filter((r) => !r.group) },
        // "at start of turn, for allies within 2 spaces": each of them has the effect
        ...rules.flatMap((rule) =>
          rule.group && unit.hp > 0
            ? w
                .targets(rule.group, unit)
                .map((member) => ({ unit: member, foe, when, rules: [rule] }))
            : [],
        ),
      ]
    })
    for (const { unit, when, foe, rules } of turns) {
      if (unit.hp <= 0) continue
      let transforms: boolean | undefined
      for (const rule of rules) {
        if (rule.when !== when) continue
        const { effect, skillId } = rule
        const applies = w.applies(rule, unit, foe, combat) === true
        if (effect.type === 'transform') transforms ||= applies
        if (applies && effect.type === 'apply_vein') {
          const at = w.veinSpaces(effect.area, unit, foe).filter((p) => {
            const { broken } = terrainAt(state.map, p)
            const there = w.living.find((u) => distance(u.position, p) === 0)
            const has = (list: VeinSpace[]) =>
              list.some(
                (v) => v.vein === effect.notOnVein && distance(v.at, p) === 0,
              )
            return (
              state.map.terrain[p.y]![p.x] !== 'wall' &&
              !(effect.notOnBreakable && broken) &&
              !(effect.notOnFoes && there && there.team !== unit.team) &&
              !has(state.veins) &&
              !has(veins)
            )
          })
          const { vein, turns } = effect
          for (const p of at)
            veins.push({ at: p, vein, team: unit.team, by: unit.id, turns })
          if (at.length > 0)
            events.push({ type: 'vein', by: unit.id, skillId, vein, at })
          continue
        }
        if (!applies || !('target' in effect)) continue
        const targets = w
          .targets(effect.target, unit, foe)
          .filter((u) => u.hp > 0)
        const source = { by: unit.id, skillId }
        for (const target of targets) {
          switch (effect.type) {
            case 'visible_stats': {
              const value = Math.abs(w.value(effect.value, unit, foe, combat))
              const { kind } = effect
              apply.push(() => {
                const current =
                  target[kind === 'bonus' ? 'bonuses' : 'penalties']
                const changed: Partial<CombatStats> = {}
                for (const stat of effect.stats) {
                  // only the highest value counts
                  if (value <= current[stat]) continue
                  current[stat] = value
                  changed[stat] = value
                }
                if (Object.keys(changed).length > 0)
                  events.push({
                    type: 'stats_changed',
                    unit: target.id,
                    ...source,
                    kind,
                    stats: changed,
                  })
              })
              break
            }
            case 'cleanse': {
              const removed = target.negativeStatuses.slice(0, effect.statuses)
              const { penalties } = structuredClone(target)
              if (
                removed.length === 0 &&
                !(effect.stats && Object.values(penalties).some((v) => v > 0))
              )
                break
              apply.push(() => {
                target.negativeStatuses = target.negativeStatuses.filter(
                  (s) => !removed.includes(s),
                )
                // a penalty of the same moment stays
                if (effect.stats)
                  for (const stat of COMBAT_STATS)
                    if (target.penalties[stat] === penalties[stat])
                      target.penalties[stat] = 0
                events.push({
                  type: 'cleansed',
                  unit: target.id,
                  ...source,
                  statuses: removed,
                  stats: effect.stats,
                })
              })
              break
            }
            case 'great_talent': {
              const max = target === unit ? effect.max : effect.maxAllies
              apply.push(() => {
                const changed: Partial<CombatStats> = {}
                for (const stat of effect.stats) {
                  const current = target.greatTalent[stat]
                  // a higher limit already used is kept
                  const next = Math.min(
                    current + Math.min(effect.value, 99 - target.stats[stat]),
                    Math.max(current, max),
                  )
                  if (next <= current) continue
                  target.greatTalent[stat] = next
                  target.stats[stat] += next - current
                  changed[stat] = next - current
                }
                if (Object.keys(changed).length > 0)
                  events.push({
                    type: 'stats_changed',
                    unit: target.id,
                    ...source,
                    kind: 'great_talent',
                    stats: changed,
                  })
              })
              break
            }
            case 'status':
              apply.push(() => {
                const list = effect.positive
                  ? target.positiveStatuses
                  : target.negativeStatuses
                if (list.includes(effect.status)) return
                list.push(effect.status)
                events.push({
                  type: 'status',
                  unit: target.id,
                  ...source,
                  status: effect.status,
                  positive: effect.positive,
                })
              })
              break
            case 'cooldown': {
              const change = w.value(effect.value, unit, foe, combat)
              apply.push(() => {
                if (target.cooldown === null) return
                const from = target.cooldown
                target.cooldown = clamp(from + change, 0, w.maxCooldown(target))
                if (target.cooldown !== from)
                  events.push({
                    type: 'cooldown_changed',
                    unit: target.id,
                    ...source,
                    from,
                    to: target.cooldown,
                  })
              })
              break
            }
            case 'heal':
            case 'hurt': {
              const value = w.value(effect.value, unit, foe, combat)
              const entry = hp.get(target) ?? { delta: 0, ...source }
              const rate = () =>
                target === unit || target === foe
                  ? (combat?.healRate(target.id) ?? w.healRate(target))
                  : w.healRate(target)
              entry.delta +=
                effect.type === 'heal' ? percentOf(value, rate()) : -value
              hp.set(target, entry)
            }
          }
        }
      }
      if (transforms !== undefined && transforms !== unit.transformed) {
        const transformed = transforms
        apply.push(() => {
          unit.transformed = transformed
          events.push({ type: 'transformed', unit: unit.id, transformed })
        })
      }
    }
    apply.forEach((run) => run())
    applyVeins(state, veins)
    for (const [unit, { delta, by, skillId }] of hp) {
      const from = unit.hp
      unit.hp = clamp(from + delta, 1, unit.stats.hp)
      if (unit.hp !== from)
        events.push({
          type: 'hp_changed',
          unit: unit.id,
          by,
          skillId,
          from,
          to: unit.hp,
        })
    }
  }

  /** A vein replaces the one of the space; several at the same moment cancel each other. */
  function applyVeins(state: BattleState, veins: VeinSpace[]) {
    const alone = veins.filter(
      (v) => !veins.some((o) => o !== v && distance(o.at, v.at) === 0),
    )
    state.veins = [
      ...state.veins.filter(
        (v) => !alone.some((o) => distance(o.at, v.at) === 0),
      ),
      ...alone,
    ]
  }

  function checkSpace(state: BattleState, unit: UnitState, to: Position) {
    if (!isOnMap(state.map, to))
      throw new IllegalActionError(`(${to.x}, ${to.y}) is not on the map`)
    if (!movement(state).canStay(unit, to))
      throw new IllegalActionError(`(${to.x}, ${to.y}) is not free`)
  }

  function find(state: BattleState, id: string): UnitState {
    const unit = state.units.find((u) => u.id === id)
    if (!unit) throw new IllegalActionError(`unknown unit: ${id}`)
    if (unit.hp <= 0) throw new IllegalActionError(`${id} is defeated`)
    return unit
  }

  /** Move the unit in `state`, after checking it may act. */
  function moveUnit(
    state: BattleState,
    id: string,
    to: Position | undefined,
    events: BattleEvent[],
  ): { unit: UnitState; spaces: number; made: MoveMade } {
    const unit = find(state, id)
    if (state.canto)
      throw new IllegalActionError(`${state.canto.unit} has to end its Canto`)
    if (unit.team !== state.phase)
      throw new IllegalActionError(`it is not the phase of ${id}`)
    if (unit.acted) throw new IllegalActionError(`${id} has already acted`)
    const m = movement(state)
    const made: MoveMade = {
      from: unit.position,
      cost: 0,
      warp: false,
      movement: m.movement(unit),
      controlled: m.isControlled(unit),
    }
    const spaces = to ? distance(unit.position, to) : 0
    if (to && spaces > 0) {
      checkSpace(state, unit, to)
      const found = m.destinations(unit).find((d) => distance(d.to, to) === 0)
      if (!found)
        throw new IllegalActionError(`${id} cannot reach (${to.x}, ${to.y})`)
      made.cost = found.cost
      made.warp = found.warp
      events.push({
        type: 'moved',
        unit: id,
        from: unit.position,
        to: { ...to },
      })
      unit.position = { ...to }
    }
    return { unit, spaces, made }
  }

  function startAttack(
    state: BattleState,
    action: Extract<Action, { type: 'attack' }>,
    events: BattleEvent[],
  ) {
    const { unit, spaces, made } = moveUnit(
      state,
      action.unit,
      action.to,
      events,
    )
    const target = find(state, action.target)
    if (target.team === unit.team)
      throw new IllegalActionError(`${target.id} is not a foe of ${unit.id}`)
    const w = world(state)
    const range = w.range(unit)
    if (range === 0) throw new IllegalActionError(`${unit.id} has no weapon`)
    if (distance(unit.position, target.position) !== range)
      throw new IllegalActionError(
        `${target.id} is not ${range} space(s) away from ${unit.id}`,
      )
    return { unit, target, made, ...resolveCombat(w, unit, target, spaces) }
  }

  /** After an attack or a hit on a structure: Canto if the unit has it, else the end of its action. */
  function endAction(
    state: BattleState,
    unit: UnitState,
    made: MoveMade,
    events: BattleEvent[],
  ) {
    const to =
      unit.hp > 0 && !unit.cantoUsed
        ? movement(state)
            .canto(unit, made)
            ?.map((d) => d.to)
        : null
    if (to && to.length > 1) {
      unit.cantoUsed = true
      state.canto = { unit: unit.id, to }
      events.push({ type: 'canto', unit: unit.id, to })
      runMoment(state, events, [{ unit, when: 'before_canto' }])
      return
    }
    runMoment(state, events, [{ unit, when: 'after_action' }])
  }

  function reach(state: BattleState, id: string): Reach {
    const unit = find(state, id)
    const m = movement(state)
    if (state.canto?.unit === id)
      return {
        movement: m.movement(unit),
        moves: state.canto.to.map((to) => ({ to, cost: 0, warp: false })),
        attacks: [],
        breaks: [],
      }
    const moves = m.destinations(unit)
    const range = world(state).range(unit)
    const from = (at: Position) =>
      moves
        .filter((d) => range > 0 && distance(d.to, at) === range)
        .map((d) => d.to)
    const breaks = spacesOf(state.map, (p) => isBreakable(state, unit, p)).map(
      (at) => ({ at, from: from(at) }),
    )
    return {
      movement: m.movement(unit),
      moves,
      attacks: state.units
        .filter((u) => u.hp > 0 && u.team !== unit.team)
        .map((u) => ({ target: u.id, from: from(u.position) }))
        .filter((a) => a.from.length > 0),
      breaks: breaks.filter((b) => b.from.length > 0),
    }
  }

  /** A structure, or the ice of the foes; not under a unit, which is hit instead. */
  function isBreakable(state: BattleState, unit: UnitState, at: Position) {
    const w = world(state)
    return (
      !w.living.some((u) => distance(u.position, at) === 0) &&
      (terrainAt(state.map, at).broken !== undefined || w.isIced(unit, at))
    )
  }

  function breakSpace(
    state: BattleState,
    unit: UnitState,
    at: Position,
    events: BattleEvent[],
  ) {
    const w = world(state)
    if (!w.isIced(unit, at)) {
      const terrain = terrainAt(state.map, at).broken!
      state.map.terrain[at.y]![at.x] = terrain
      events.push({ type: 'broken', by: unit.id, at: { ...at }, terrain })
      return
    }
    const ice = w.veinAt(at)!
    const { becomes } = db.vein(ice.vein)!
    events.push({
      type: 'vein_broken',
      by: unit.id,
      at: { ...at },
      vein: ice.vein,
      becomes,
    })
    if (becomes) ice.vein = becomes
    else state.veins = state.veins.filter((v) => v !== ice)
  }

  function finishAction(unit: UnitState) {
    unit.acted = true
    unit.penalties = zero()
    unit.negativeStatuses = []
  }

  function preview(
    state: BattleState,
    action: Extract<Action, { type: 'attack' }>,
  ): CombatForecast {
    return startAttack(structuredClone(state), action, []).forecast
  }

  function apply(previous: BattleState, action: Action): ActionResult {
    const state = structuredClone(previous)
    const events: BattleEvent[] = []

    switch (action.type) {
      case 'move': {
        if (state.canto) {
          const { unit: id, to } = state.canto
          const unit = find(state, id)
          if (action.unit !== id)
            throw new IllegalActionError(`${id} has to end its Canto`)
          if (!to.some((p) => distance(p, action.to) === 0))
            throw new IllegalActionError(
              `${id} cannot reach (${action.to.x}, ${action.to.y})`,
            )
          if (distance(unit.position, action.to) > 0)
            events.push({
              type: 'moved',
              unit: id,
              from: unit.position,
              to: { ...action.to },
            })
          unit.position = { ...action.to }
          state.canto = null
          runMoment(state, events, [{ unit, when: 'after_action' }])
          break
        }
        const { unit } = moveUnit(state, action.unit, action.to, events)
        finishAction(unit)
        runMoment(state, events, [{ unit, when: 'after_action' }])
        break
      }
      case 'attack': {
        const { unit, target, made, forecast, view } = startAttack(
          state,
          action,
          events,
        )
        events.push({ type: 'combat', forecast })
        for (const [u, side] of [
          [unit, forecast.attacker],
          [target, forecast.defender],
        ] as const) {
          u.hp = side.hpAfter
          u.cooldown = side.cooldownAfter
          if (u.hp === 0) events.push({ type: 'defeated', unit: u.id })
        }
        // before the effects of this combat, which last through the next action
        finishAction(unit)
        runMoment(
          state,
          events,
          [
            { unit, when: 'after_combat', foe: target },
            { unit: target, when: 'after_combat', foe: unit },
          ],
          view,
        )
        // after the effects which ask whether this combat was the first
        unit.combats.own++
        target.combats.foe++
        endAction(state, unit, made, events)
        break
      }
      case 'break': {
        const { unit, made } = moveUnit(state, action.unit, action.to, events)
        const { at } = action
        const range = world(state).range(unit)
        if (!isOnMap(state.map, at) || !isBreakable(state, unit, at))
          throw new IllegalActionError(`(${at.x}, ${at.y}) is not breakable`)
        if (range === 0 || distance(unit.position, at) !== range)
          throw new IllegalActionError(
            `(${at.x}, ${at.y}) is not ${range} space(s) away from ${unit.id}`,
          )
        breakSpace(state, unit, at, events)
        finishAction(unit)
        endAction(state, unit, made, events)
        break
      }
      case 'end_phase':
        if (state.canto) {
          const unit = find(state, state.canto.unit)
          state.canto = null
          runMoment(state, events, [{ unit, when: 'after_action' }])
        }
        for (const unit of state.units) {
          if (unit.team === state.phase && !unit.acted) finishAction(unit)
        }
        if (state.phase === 'enemy') state.turn++
        state.phase = other(state.phase)
        startPhase(state, events)
        break
      default:
        throw new IllegalActionError(
          `unknown action: ${JSON.stringify(action satisfies never)}`,
        )
    }
    return { state, events }
  }

  return { createBattle, preview, reach, apply, stats }
}
