import { expect, it } from 'vitest'
import { expandSkillEffects } from '../src/index.js'

it('reads the compact file of the effects', () => {
  const guard = [{ effects: [] }]
  expect(
    expandSkillEffects({
      definitions: [['Guard', guard]],
      effects: [{ body: [[]] }, { body: [], glossary: [0] }],
      skills: { a: 1, b: 0, c: 1 },
    }),
  ).toEqual([
    { id: 'a', effects: { body: [], glossary: { Guard: guard } } },
    { id: 'b', effects: { body: [[]], glossary: {} } },
    { id: 'c', effects: { body: [], glossary: { Guard: guard } } },
  ])
})
