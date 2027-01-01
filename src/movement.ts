/** Where a unit can go: its movement, the skills which change it, warps and Canto. */
import { baseWarps } from './domains.js'
import {
  isOfClass,
  type AssistUsage,
  type Displacement,
  type Effect,
} from './compile.js'
import { isOnMap, spacesOf, terrainAt } from './terrain.js'
import type { BattleMap, MoveType, Position, UnitState } from './types.js'
import { distance, inDifficultArea, type World } from './world.js'

const MOVEMENT: Record<MoveType, number> = {
  Infantry: 2,
  Armored: 1,
  Cavalry: 3,
  Flying: 2,
}
const DIRECTIONS = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0],
] as const

export interface Destination {
  to: Position
  /** Movement spent; 0 for a warp. */
  cost: number
  warp: boolean
}

/** What a unit did before Canto. */
export interface MoveMade {
  from: Position
  /** Where it acted from: an Assist or a combat may move it after that. */
  to: Position
  cost: number
  warp: boolean
  /** The movement it had. */
  movement: number
  /** Canto Control was active. */
  controlled: boolean
}

type Of<T extends Effect['type']> = Extract<Effect, { type: T }>

const key = ({ x, y }: Position) => `${x},${y}`

export class Movement {
  constructor(
    private world: World,
    private map: BattleMap,
  ) {}

  /** The effects of a type which act on the map now. */
  private effects<T extends Effect['type']>(unit: UnitState, type: T): Of<T>[] {
    return this.found(unit, type).map(({ effect }) => effect)
  }

  /** "Warp movement granted by this skill is not affected by movement obstruction effects". */
  private unstoppable(owner: UnitState, skillId: string): boolean {
    return this.world
      .rules(owner)
      .some(
        (rule) =>
          rule.skillId === skillId && rule.effect.type === 'warp_unobstructed',
      )
  }

  private found<T extends Effect['type']>(
    unit: UnitState,
    type: T,
  ): { skillId: string; effect: Of<T> }[] {
    return this.world
      .rules(unit)
      .filter(
        (rule) =>
          rule.when === 'map' &&
          rule.effect.type === type &&
          this.world.applies(rule, unit) === true,
      )
      .map((rule) => ({
        skillId: rule.skillId,
        effect: rule.effect as Of<T>,
      }))
  }

  private has(unit: UnitState, type: Effect['type']): boolean {
    return this.effects(unit, type).length > 0
  }

  isControlled(unit: UnitState): boolean {
    return this.has(unit, 'canto_control')
  }

  /** Spaces of normal movement. */
  movement(unit: UnitState): number {
    const boosted = this.effects(unit, 'extra_movement')
    if (this.has(unit, 'gravity')) return 1
    if (
      this.has(unit, 'stall') &&
      this.world.hasStatus(unit, 'Mobility increased')
    )
      return 1
    return (
      MOVEMENT[this.world.hero(unit).moveType] +
      Math.max(0, ...boosted.map((e) => e.value))
    )
  }

  /** Every space the unit can go to, its own included. */
  destinations(unit: UnitState): Destination[] {
    if (this.world.activeStyle(unit)?.stationary)
      return [{ to: unit.position, cost: 0, warp: false }]
    return merge([
      ...this.walk(unit, this.movement(unit), true),
      ...this.warps(unit).map((to) => ({ to, cost: 0, warp: true })),
    ])
  }

  /** The spaces Canto Control leaves; Salvage gives one more. */
  private controlledCanto(unit: UnitState): number {
    const [eased] = this.effects(unit, 'eased_canto_control')
    return this.world.range(unit) === 1 ? (eased?.near ?? 1) : (eased?.far ?? 0)
  }

  /** Canto Control ends the action of a unit which would have Canto. */
  losesCanto(unit: UnitState, made: MoveMade): boolean {
    return (
      this.effects(unit, 'canto').some(
        ({ turns }) =>
          !turns ||
          (this.world.turn >= turns[0] && this.world.turn <= turns[1]),
      ) &&
      this.controlledCanto(unit) === 0 &&
      (made.controlled ||
        this.isControlled(unit) ||
        !!this.world.veinOn(unit, 'foes')?.cantoControl)
    )
  }

  /** The spaces of Canto, or null when the unit does not have it. */
  canto(unit: UnitState, made: MoveMade): Destination[] | null {
    const cantos = this.effects(unit, 'canto').filter(
      ({ turns }) =>
        !turns || (this.world.turn >= turns[0] && this.world.turn <= turns[1]),
    )
    if (cantos.length === 0) return null
    let spaces = -1
    let warps: Position[] = []
    for (const { kind, plus, min, max } of cantos) {
      switch (kind.type) {
        case 'fixed':
          spaces = Math.max(spaces, kind.spaces)
          break
        case 'remaining':
        case 'distance': {
          let value = distance(made.from, made.to)
          if (kind.type === 'remaining')
            value = made.warp ? 0 : Math.max(0, made.movement - made.cost)
          // "if unit used a movement skill that warped them, unit can move 1 space"
          else if (made.warp && min !== undefined) value = -plus
          value = Math.max(min ?? 0, value + plus)
          spaces = Math.max(spaces, Math.min(max ?? value, value))
          break
        }
        case 'ally':
          warps = warps.concat(
            this.nearAllies(unit, kind.allyWithin, kind.within),
          )
          break
        case 'square':
          warps = warps.concat(
            this.spaces(
              (p) =>
                Math.max(
                  Math.abs(p.x - unit.position.x),
                  Math.abs(p.y - unit.position.y),
                ) <= kind.radius,
            ),
          )
          break
        case 'recall':
          warps.push(made.from)
      }
    }
    // "even if that movement exceeds the Canto distance limit"
    let guided: Position[] = []
    for (const ally of this.world.allies(unit)) {
      const away = distance(ally.position, unit.position)
      for (const e of this.effects(ally, 'canto_guidance'))
        if (
          away <= e.allyWithin &&
          (!e.status || this.world.hasStatus(unit, e.status)) &&
          this.isArmedWith(unit, e.weapons)
        )
          guided = guided.concat(
            this.spaces((p) => distance(p, ally.position) <= e.within),
          )
    }
    if (
      made.controlled ||
      this.isControlled(unit) ||
      this.world.veinOn(unit, 'foes')?.cantoControl
    ) {
      spaces = this.controlledCanto(unit)
      if (spaces === 0) return null
      // the warps an ally gives stay (seen in game)
      warps = []
    }
    const limit = Math.max(0, spaces)
    return merge([
      ...this.walk(unit, limit),
      // "cannot warp a distance greater than unit would be able to move with normal Canto movement"
      ...this.warps(unit)
        .filter((to) => distance(unit.position, to) <= limit)
        .concat(
          [...warps, ...guided].filter((to) => this.canWarpTo(unit, to, false)),
        )
        .map((to) => ({ to, cost: 0, warp: true })),
    ])
  }

  /** An ally lets the unit use Canto, whatever its own skills. */
  hasGuidedCanto(unit: UnitState): boolean {
    return this.world
      .allies(unit)
      .some((ally) =>
        this.effects(ally, 'canto_guidance').some(
          (e) =>
            distance(ally.position, unit.position) <= e.allyWithin &&
            (!e.status || this.world.hasStatus(unit, e.status)) &&
            this.isArmedWith(unit, e.weapons),
        ),
      )
  }

  private isArmedWith(unit: UnitState, weapons: string[] | undefined) {
    const hero = this.world.hero(unit)
    return !weapons || weapons.some((name) => isOfClass(hero, name))
  }

  private spaces(test: (p: Position) => boolean): Position[] {
    return spacesOf(this.map, test)
  }

  private unitAt(p: Position): UnitState | undefined {
    return this.world.living.find((u) => distance(u.position, p) === 0)
  }

  private isFree(unit: UnitState, p: Position): boolean {
    const there = this.unitAt(p)
    return !there || there.id === unit.id
  }

  /** The effects of a type of the foes' Divine Vein on a space. */
  private veinEffects<T extends Effect['type']>(
    unit: UnitState,
    p: Position,
    type: T,
  ): Of<T>[] {
    return (this.world.veinOn(unit, 'foes', p)?.rules ?? [])
      .map((rule) => rule.effect)
      .filter((e): e is Of<T> => e.type === type)
  }

  private terrainCost(
    unit: UnitState,
    p: Position,
    moveType = this.world.hero(unit).moveType,
  ): number | null {
    if (this.world.isIced(unit, p)) return null
    const { cost, base } = terrainAt(this.map, p)
    return base && base.team !== unit.team ? null : cost[moveType]
  }

  /** Free, and a space the unit can stand on. */
  canStay(unit: UnitState, p: Position): boolean {
    return this.isFree(unit, p) && this.terrainCost(unit, p) !== null
  }

  /** Whether the unit can stand on this terrain, free or not. */
  canEnter(unit: UnitState, p: Position): boolean {
    return isOnMap(this.map, p) && this.terrainCost(unit, p) !== null
  }

  /** The movements after a combat, or null when one of the units cannot go there. */
  combatMoves(
    kinds: Displacement[],
    unit: UnitState,
    foe: UnitState,
    partner?: UnitState,
  ): { unit: UnitState; to: Position }[] | null {
    const [here, there] = [unit.position, foe.position]
    const dx = Math.sign(there.x - here.x)
    const dy = Math.sign(there.y - here.y)
    const away = (p: Position, side: number) =>
      // "away" is in a straight line
      dx !== 0 && dy !== 0 ? null : { x: p.x + dx * side, y: p.y + dy * side }
    const wanted: { unit: UnitState; to: Position | null }[] = []
    if (kinds.includes('swap'))
      wanted.push({ unit, to: there }, { unit: foe, to: here })
    else if (kinds.includes('swap_partner')) {
      if (partner)
        wanted.push({ unit, to: partner.position }, { unit: partner, to: here })
    } else if (kinds.includes('unit_away')) {
      wanted.push({ unit, to: away(here, -1) })
      if (kinds.includes('follow')) wanted.push({ unit: foe, to: here })
    } else if (kinds.includes('foe_away'))
      wanted.push({ unit: foe, to: away(there, 1) })
    // a defeated unit does not move
    const moves = wanted.filter((m) => m.unit.hp > 0)
    const leaving = moves.map((m) => m.unit.id)
    const possible = moves.every(({ unit: moved, to }) => {
      if (!to || !this.canEnter(moved, to)) return false
      const found = this.unitAt(to)
      return !found || leaving.includes(found.id)
    })
    return possible ? (moves as { unit: UnitState; to: Position }[]) : null
  }

  /** Where an Assist used from `at` moves both units; null when one of them cannot go there. */
  assistMoves(
    { kind, spaces }: NonNullable<AssistUsage['move']>,
    user: UnitState,
    at: Position,
    target: UnitState,
  ): { unit: UnitState; to: Position }[] | null {
    const there = target.position
    const dx = there.x - at.x
    const dy = there.y - at.y
    const from = (p: Position, n: number) => ({
      x: p.x + dx * n,
      y: p.y + dy * n,
    })
    // both leave the space where they are
    const enters = (unit: UnitState, p: Position) => {
      if (!isOnMap(this.map, p) || this.terrainCost(unit, p) === null)
        return false
      const found = this.unitAt(p)
      return !found || found.id === user.id || found.id === target.id
    }
    const all = (moves: { unit: UnitState; to: Position }[]) =>
      moves.every(({ unit, to }) => enters(unit, to)) ? moves : null
    switch (kind) {
      case 'reposition':
        return all([{ unit: target, to: from(at, -1) }])
      case 'pivot':
        return all([{ unit: user, to: from(there, 1) }])
      case 'draw_back':
        return all([
          { unit: user, to: from(at, -1) },
          { unit: target, to: at },
        ])
      case 'swap':
        return all([
          { unit: user, to: there },
          { unit: target, to: at },
        ])
      case 'push': {
        // over units and any terrain but walls and structures; else as far as it can
        let last: Position | null = null
        for (let n = 1; n <= spaces; n++) {
          const p = from(there, n)
          if (
            !isOnMap(this.map, p) ||
            this.world.isIced(target, p) ||
            terrainAt(this.map, p).cost.Flying === null
          )
            break
          if (enters(target, p)) last = p
        }
        return last && [{ unit: target, to: last }]
      }
    }
  }

  /** The spaces foes keep the unit from moving through, or from warping into. */
  private blocked(
    unit: UnitState,
    type: 'obstruct' | 'prevent_warp',
  ): (p: Position) => boolean {
    if (this.has(unit, 'pass')) return () => false
    const range = this.world.range(unit)
    const bulwark = this.world.activeStyle(unit)?.bulwark
    const reached = bulwark === 'range' ? this.world.attackRange(unit) : bulwark
    const areas = this.world.foes(unit).flatMap((foe) =>
      this.effects(foe, type).flatMap((e) => {
        // the foes which stop only some Ranges are those with Bulwark
        const within =
          reached && type === 'obstruct' && e.range !== undefined
            ? reached
            : e.range === undefined || e.range === range
              ? e.within
              : null
        return within === null ? [] : { center: foe.position, within }
      }),
    )
    return (p) =>
      areas.some((a) => distance(a.center, p) <= a.within) ||
      this.veinEffects(unit, p, type).length > 0
  }

  /** `capped`: no terrain costs more than the whole movement, so Gravity still lets infantry enter a forest. */
  private walk(
    unit: UnitState,
    movement: number,
    capped = false,
  ): Destination[] {
    const steady = this.has(unit, 'ignore_terrain')
    const pass = this.has(unit, 'pass')
    const leap = this.has(unit, 'leap')
    const obstructed = this.blocked(unit, 'obstruct')
    const foes = this.world.foes(unit)
    const hindered = foes.flatMap((foe) =>
      this.effects(foe, 'difficult_terrain').map((e) => ({ foe, ...e })),
    )
    const range = this.world.range(unit)
    const difficult = (p: Position) =>
      hindered.some(({ foe, ...area }) =>
        inDifficultArea(area, foe.position, p),
      ) ||
      this.veinEffects(unit, p, 'difficult_terrain').some(
        (e) => e.range === undefined || e.range === range,
      )
    const pathfinders = new Set(
      this.world
        .allies(unit)
        .filter((ally) => this.has(ally, 'pathfinder'))
        .map((ally) => key(ally.position)),
    )
    const enter = (p: Position): number | null => {
      const cost = this.terrainCost(unit, p)
      if (cost === null) return null
      const terrain = capped ? Math.min(cost, movement) : cost
      if (pathfinders.has(key(p))) return 0
      if (steady) return 1
      // "movement cost cannot exceed unit's allowed movement"
      return difficult(p)
        ? Math.min(terrain + 1, Math.max(terrain, movement))
        : terrain
    }

    /** `leaping`: above a space where the unit cannot stay. */
    type Step = { p: Position; cost: number; leaping: boolean }
    const best = new Map<string, Step>()
    const queue: Step[] = [{ p: unit.position, cost: 0, leaping: false }]
    while (queue.length > 0) {
      queue.sort((a, b) => a.cost - b.cost)
      const step = queue.shift()!
      const id = `${key(step.p)}${step.leaping ? '^' : ''}`
      if (best.has(id)) continue
      best.set(id, step)
      const start = distance(step.p, unit.position) === 0
      if (!start && obstructed(step.p)) continue
      for (const [dx, dy] of DIRECTIONS) {
        const p = { x: step.p.x + dx, y: step.p.y + dy }
        if (!isOnMap(this.map, p)) continue
        const there = this.unitAt(p)
        if (there && there.team !== unit.team && !pass) continue
        let cost = enter(p)
        const leaping = cost === null
        if (leaping) {
          const flying = this.terrainCost(unit, p, 'Flying')
          if (!leap || step.leaping || flying === null) continue
          cost = flying
        }
        if (step.cost + cost! <= movement)
          queue.push({ p, cost: step.cost + cost!, leaping })
      }
    }
    return [...best.values()]
      .filter((s) => !s.leaping && this.isFree(unit, s.p))
      .map(({ p, cost }) => ({ to: p, cost, warp: false }))
  }

  private canWarpTo(unit: UnitState, p: Position, unobstructed: boolean) {
    return (
      isOnMap(this.map, p) &&
      this.canStay(unit, p) &&
      (unobstructed ||
        (!this.isHeld(unit) && !this.blocked(unit, 'prevent_warp')(p)))
    )
  }

  /** "Foe cannot warp from this space" */
  private isHeld(unit: UnitState): boolean {
    return (
      !this.has(unit, 'pass') &&
      this.veinEffects(unit, unit.position, 'prevent_warp').length > 0
    )
  }

  private nearAllies(
    unit: UnitState,
    allyWithin: number | undefined,
    within: number,
    accepts: (ally: UnitState) => boolean = () => true,
  ): Position[] {
    const allies = this.world
      .allies(unit)
      .filter(
        (ally) =>
          distance(ally.position, unit.position) <= (allyWithin ?? Infinity) &&
          accepts(ally),
      )
    return this.spaces((p) =>
      allies.some((ally) => distance(ally.position, p) <= within),
    )
  }

  /** The spaces at this distance from a foe which are the nearest to the unit. */
  private nearestAround(unit: UnitState, foe: Position, at: number) {
    const around = this.spaces(
      (p) => distance(p, foe) === at && this.terrainCost(unit, p) !== null,
    )
    const gap = (p: Position) => distance(p, unit.position)
    const least = Math.min(...around.map(gap))
    return around.filter((p) => gap(p) === least)
  }

  private warps(unit: UnitState): Position[] {
    const usual: Position[] = []
    // "warp effects from structures" are not stopped either
    const sure: Position[] = baseWarps(this.map, unit)
    for (const { effect: e, skillId } of this.found(unit, 'warp')) {
      const found = this.unstoppable(unit, skillId) ? sure : usual
      if (e.around) {
        const { within, kinds } = e.around
        const centers = this.spaces(
          (p) =>
            distance(p, unit.position) <= within &&
            kinds.some((kind) =>
              kind === 'ally'
                ? this.world
                    .allies(unit)
                    .some((ally) => distance(ally.position, p) === 0)
                : this.world.isTerrain(p, kind),
            ),
        )
        found.push(
          ...this.spaces((p) =>
            centers.some((center) => distance(center, p) <= e.within),
          ),
        )
      } else if (e.ally) {
        const allies = this.world.targets(e.ally, unit)
        found.push(
          ...this.spaces((p) =>
            allies.some((ally) => distance(ally.position, p) <= e.within),
          ),
        )
      } else if (e.ofUnit)
        found.push(
          ...this.spaces(
            (p) =>
              distance(p, unit.position) <= e.within &&
              (!e.vein || this.world.veinAt(p) !== undefined),
          ),
        )
      else
        found.push(
          ...this.nearAllies(
            unit,
            e.allyWithin,
            e.within,
            (ally) =>
              (!e.partner ||
                ally.id === unit.partner ||
                (e.partner !== true &&
                  this.world.hasStatus(ally, e.partner.orStatus))) &&
              this.world.isOfMove(ally, e.move) &&
              (!e.status || this.world.hasStatus(ally, e.status)) &&
              (!e.hp || this.world.hpPercentIs(ally, e.hp.op, e.hp.value)) &&
              (!e.enteredCombat ||
                ally.combats.own + ally.combats.foe > 0 ||
                (!!e.orAssist && ally.assists.used > 0)),
          ),
        )
    }
    for (const { effect: e, skillId } of this.found(unit, 'warp_to_foe'))
      for (const { position, fought } of this.world.foes(unit)) {
        if (e.fought && !fought) continue
        if (distance(position, unit.position) > (e.foeWithin ?? Infinity))
          continue
        ;(this.unstoppable(unit, skillId) ? sure : usual).push(
          ...this.nearestAround(
            unit,
            position,
            e.at === 'unit_range' ? this.world.range(unit) : e.at,
          ),
        )
      }
    // Inevitable Death: "not affected by movement obstruction effects from skills"
    const range = this.world.range(unit)
    for (const foe of range ? this.world.foes(unit) : [])
      for (const e of this.effects(foe, 'approached_by_foes'))
        if (distance(foe.position, unit.position) <= e.within)
          sure.push(...this.nearestAround(unit, foe.position, range))
    for (const ally of this.world.allies(unit)) {
      for (const { effect: e, skillId } of this.found(ally, 'guidance')) {
        if (
          distance(ally.position, unit.position) > (e.allyWithin ?? Infinity) ||
          !this.world.isOfMove(unit, e.move) ||
          !this.isArmedWith(unit, e.weapons)
        )
          continue
        const area = this.spaces((p) => distance(p, ally.position) <= e.within)
        ;(e.unobstructed || this.unstoppable(ally, skillId)
          ? sure
          : usual
        ).push(...area)
      }
    }
    for (const e of this.effects(unit, 'dash')) {
      const stops = e.unobstructed
        ? () => false
        : this.blocked(unit, 'obstruct')
      for (const [dx, dy] of DIRECTIONS) {
        for (let n = 1; n <= e.spaces; n++) {
          const p = { x: unit.position.x + dx * n, y: unit.position.y + dy * n }
          const there = this.unitAt(p)
          if (
            !isOnMap(this.map, p) ||
            (there && there.team !== unit.team) ||
            this.terrainCost(unit, p) === null
          )
            break
          ;(e.unobstructed ? sure : usual).push(p)
          if (stops(p)) break
        }
      }
    }
    return [
      ...usual.filter((p) => this.canWarpTo(unit, p, false)),
      ...sure.filter((p) => this.canWarpTo(unit, p, true)),
    ]
  }
}

/** Each space once, walking rather than warping when both are possible. */
function merge(list: Destination[]): Destination[] {
  const found = new Map<string, Destination>()
  for (const d of list) if (!found.has(key(d.to))) found.set(key(d.to), d)
  return [...found.values()]
}
