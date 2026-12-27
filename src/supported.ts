/**
 * What feh-skill-effects may write that this version of the engine knows. The two projects are published in any order:
 * a sentence with anything else is replaced by a text, which the engine never executes and always reports.
 */
import { VOCABULARY } from './vocabulary.js'

/** By shape, then by field: the values seen, or their kind. */
export type Vocabulary = Record<string, Record<string, readonly string[]>>

/** Names and texts: any value may come without a change of the engine. */
const OPEN = new Set([
  'effect',
  'expr',
  'keyword',
  'notes',
  'or_status',
  'partner_or_status',
  'status',
  'statuses',
  'style',
  'text',
  'vein',
  'without',
])

/** Where one of them is known, so are the others. */
const FAMILIES: Record<string, string> = {
  ...family('@color', ['red', 'blue', 'green', 'colorless']),
  ...family('@move', ['infantry', 'armored', 'cavalry', 'flying']),
  ...family('@weapon', ['sword', 'lance', 'axe']),
  ...family('@stat', ['atk', 'spd', 'def', 'res']),
}
function family(name: string, members: string[]) {
  return Object.fromEntries(members.map((member) => [member, name]))
}

/** `report` is called for each value found; it stops when `report` returns true. */
function visit(
  node: unknown,
  parent: string,
  report: (shape: string, field: string, value: string) => boolean,
): boolean {
  if (Array.isArray(node))
    return node.some((item) => visit(item, parent, report))
  if (typeof node !== 'object' || node === null) return false
  const { type } = node as { type?: unknown }
  const shape = typeof type === 'string' ? type : `.${parent}`
  return Object.entries(node).some(
    ([field, value]) =>
      value !== undefined &&
      ((Array.isArray(value) && report(shape, field, '[]')) ||
        [value]
          .flat(Infinity)
          .some((item) => report(shape, field, valueOf(field, item))) ||
        visit(value, field, report)),
  )
}

function valueOf(field: string, item: unknown): string {
  if (item === null) return 'null'
  if (typeof item !== 'string') return typeof item
  if (OPEN.has(field)) return '*'
  return Object.hasOwn(FAMILIES, item) ? FAMILIES[item]! : `=${item}`
}

/** The first part of a sentence that is not in the vocabulary. */
export function unsupportedPart(
  sentence: unknown,
  vocabulary: Vocabulary = VOCABULARY,
): string | null {
  let found: string | null = null
  visit(sentence, 'body', (shape, field, value) => {
    const fields = Object.hasOwn(vocabulary, shape) ? vocabulary[shape]! : null
    const known = fields && Object.hasOwn(fields, field) ? fields[field]! : null
    if (known?.includes(value)) return false
    found = !fields
      ? shape
      : !known
        ? `${shape}.${field}`
        : `${shape}.${field} ${value}`
    return true
  })
  return found
}

/** A sentence the engine reports instead of executing it. */
export function unsupported(text: string) {
  return { effects: [{ type: 'text', text }] }
}

/** The same sentences, in paragraphs or not, with a text for those this version does not know. */
export function supportedBody(body: unknown[]): unknown[] {
  return body.map((item) => {
    if (Array.isArray(item)) return supportedBody(item)
    const part = unsupportedPart(item)
    return part === null
      ? item
      : unsupported(`not supported by this version of the simulator: ${part}`)
  })
}

/** Add what these bodies contain to a vocabulary. */
export function learn(vocabulary: Vocabulary, bodies: unknown[]): Vocabulary {
  const result = new Map(
    Object.entries(vocabulary).map(([shape, fields]) => [
      shape,
      new Map(Object.entries(fields).map(([k, v]) => [k, new Set(v)])),
    ]),
  )
  visit(bodies, 'body', (shape, field, value) => {
    const fields = result.get(shape) ?? new Map<string, Set<string>>()
    result.set(shape, fields)
    fields.set(field, (fields.get(field) ?? new Set()).add(value))
    return false
  })
  const sorted = <T>(map: Map<string, T>) =>
    [...map].sort(([a], [b]) => (a < b ? -1 : 1))
  return Object.fromEntries(
    sorted(result).map(([shape, fields]) => [
      shape,
      Object.fromEntries(
        sorted(fields).map(([k, values]) => [k, [...values].sort()]),
      ),
    ]),
  )
}
