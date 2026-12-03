# Zobel

Zobel is a fork of the Matrix client Sable (sable-next) that merges Sable's `main` every day.
More than one person works on it, each with their own Claude, and the Claudes share no memory:
what the others need to know goes into the repository.

Before the first change in a session, read:

- `docs/zobel.md`: how Zobel keeps its changes small, which of Sable's files it edits and why,
  how each Zobel feature is built, how releases work.
- `docs/zobel-setup.md` (German): setting up a machine, testing, and the rules for working
  side by side.

The rules in short:

- Zobel's code goes under `src/lib/zobel`, `scripts/zobel`, `zobel/` and `tests/e2e/zobel-*`.
  Edits to Sable's files stay a few lines and are listed in `docs/zobel.md`. Do not reformat,
  move or rename Sable's code.
- Never submit anything from this repository to Sable: it does not accept AI-generated work.
- Work on a branch of its own, made from the current `origin/main`, with an issue assigned to
  you. Check open issues, pull requests and branches first. Do not push to `main` (merges with
  Sable excepted) and do not start a release; lukreaner decides both.
- A change people notice comes with a file in `zobel/changes`, the README's list "How Zobel
  differs from Sable", a `features.ts` entry for new features, and text in
  `src/lib/zobel/locales` (English and German) – all in the same commit.
- Check interface changes in the running app, not only with unit tests. Run unit tests with
  `--maxWorkers=1` on small machines.
