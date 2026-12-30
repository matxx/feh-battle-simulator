/** The areas of the Specials before combat: https://feheroes.fandom.com/wiki/Area-of-effect_Special. */
import type { Position } from './types.js'

/**
 * By the number the game gives to the area. From the target: `x` and `y` are positive to the right and to the top, and
 * symmetrical.
 */
const SYMMETRICAL: Record<number, (x: number, y: number) => boolean> = {
  // Blazing and Growing Flame
  1: (x, y) => y === 0 && x <= 2,
  2: (x, y) => (y === 0 && x <= 2) || (x === 1 && y === 1),
  // Wind
  3: (x, y) => x + y <= 1,
  4: (x, y) => x <= 1 && y <= 1,
  // Thunder
  5: (x, y) => x === 0 && y <= 2,
  6: (x, y) => (x === 0 && y <= 3) || (y === 0 && x <= 1),
  // Light
  7: (x, y) => x === y && x <= 1,
  8: (x, y) => x + y === 0 || x + y === 2,
}
/** Override: 3 rows and 3 columns, the target in the middle of the side next to the unit. */
const AHEAD = 9
/** The same when the unit is diagonal, below on the left: a square on its corner. */
const AHEAD_DIAGONAL = [
  [0, 0],
  [-1, 1],
  [0, 1],
  [0, 2],
  [1, 0],
  [2, 0],
  [1, -1],
  [1, 1],
]

/** Whether the engine knows the spaces of this area. */
export function isKnownArea(shape: number | undefined): shape is number {
  return shape !== undefined && (shape === AHEAD || shape in SYMMETRICAL)
}

/** Whether the Special of a unit, at `from`, hits `p` when its target is at `target`; null: unknown area. */
export function inSpecialArea(
  shape: number | undefined,
  target: Position,
  from: Position,
  p: Position,
): boolean | null {
  if (!isKnownArea(shape)) return null
  const dx = p.x - target.x
  const dy = p.y - target.y
  if (shape !== AHEAD) return SYMMETRICAL[shape]!(Math.abs(dx), Math.abs(dy))

  const ahead = { x: target.x - from.x, y: target.y - from.y }
  const [sx, sy] = [Math.sign(ahead.x), Math.sign(ahead.y)]
  if (Math.abs(ahead.x) === Math.abs(ahead.y))
    return AHEAD_DIAGONAL.some(([x, y]) => dx === x! * sx && dy === y! * sy)
  const vertical = Math.abs(ahead.y) > Math.abs(ahead.x)
  const depth = vertical ? dy * sy : dx * sx
  return depth >= 0 && depth <= 2 && Math.abs(vertical ? dx : dy) <= 1
}
