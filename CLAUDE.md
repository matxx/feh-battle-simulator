# CLAUDE.md

## Skill effects

- Skill effects come from feh-skill-effects. Never write a workaround here for something it gets wrong, leaves as text
  or does not type: no parsing of descriptions or `text` nodes, no correction of its output, no guess from context.
- Report the problem to the user instead, with the skills concerned and the expected output, so that it is fixed in
  feh-skill-effects directly.
- Meanwhile, the part concerned goes to `ignored`: never execute an effect that is not fully understood.

## Rules of the game

- Write every rule and its source in `docs/rules.md`. The FEH wiki is a source; only read it, never edit it.
- Never execute from memory a rule that no source confirms: list it under "To confirm in the game".
