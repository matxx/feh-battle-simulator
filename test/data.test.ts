import { expect, it } from 'vitest'
import { createDatabase, expandSkillEffects } from '../src/index.js'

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

it('reads the games of a hero as indexes, or as the names of older data', () => {
  const titles = (games: (number | string)[]) =>
    createDatabase({
      units: [
        {
          id: 'a',
          full_name: 'a',
          move_type: 'Infantry',
          weapon_type: 'Red Sword',
          games,
        },
      ],
      unitsStats: [{ id: 'a' }],
      skills: [],
      skillsUnits: [],
      skillEffects: [],
    }).hero('a').titles
  expect(titles([3, 0])).toEqual([3, 0])
  expect(
    titles(['Fire Emblem: Three Houses', 'Fire Emblem Warriors: Three Hopes']),
  ).toEqual(['Fire Emblem: Three Houses'])
})
