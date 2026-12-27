import { describe, expect, it } from 'vitest'
import { createDatabase } from '../src/index.js'
import { learn, supportedBody, unsupportedPart } from '../src/supported.js'

const damage = { scope: 'combat', effects: [{ type: 'damage', value: 7 }] }
const skill = (body: unknown[] | null) =>
  createDatabase({
    units: [],
    unitsStats: [],
    skills: [{ id: 'SID_x', name: 'x', category: 'passivea' }],
    skillsUnits: [],
    skillEffects: body ? [{ id: 'SID_x', effects: { body: [body] } }] : [],
  }).skill('SID_x')

describe('an export newer than the engine', () => {
  it.each([
    ['a type', { effects: [{ type: 'time_travel', turns: 1 }] }, 'time_travel'],
    [
      'a field',
      { effects: [{ type: 'damage', value: 7, on_mondays: true }] },
      'damage.on_mondays',
    ],
    [
      'a value',
      { scope: 'yesterday', effects: [{ type: 'damage', value: 7 }] },
      '.body.scope =yesterday',
    ],
    [
      'a kind of value',
      { effects: [{ type: 'damage', value: [7, 8] }] },
      'damage.value []',
    ],
  ])('reports %s it does not know, and executes the rest', (_, node, part) => {
    expect(unsupportedPart(node)).toBe(part)
    const { rules, ignored } = skill([node, damage])
    expect(rules).toHaveLength(1)
    expect(ignored).toHaveLength(1)
    expect(ignored[0]).toMatchObject({ kind: 'combat' })
    expect(ignored[0]!.text).toContain(part)
  })

  it('accepts new names, and values of a known family', () => {
    expect(
      unsupportedPart({
        if: { type: 'status_active', status: 'Brand New Status', who: 'unit' },
        effects: [{ type: 'keyword', keyword: 'Brand New Keyword' }],
      }),
    ).toBeNull()
  })

  it('keeps the shape of the texts, in paragraphs or not', () => {
    expect(supportedBody([damage])).toEqual([damage])
    expect(supportedBody([[damage], [damage]])).toEqual([[damage], [damage]])
  })
})

describe('an export older than feh-data', () => {
  it('reports the skills without published effects', () => {
    expect(skill(null).ignored).toMatchObject([{ kind: 'combat' }])
  })

  it('does not report the skills without any effect', () => {
    expect(skill([]).ignored).toEqual([])
  })
})

it('learns without forgetting', () => {
  const known = learn({}, [damage])
  const more = learn(known, [{ effects: [{ type: 'damage', percent: 10 }] }])
  expect(more.damage).toMatchObject({
    percent: ['number'],
    value: ['number'],
  })
  expect(unsupportedPart(damage, more)).toBeNull()
})
