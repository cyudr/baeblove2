# CLAUDE.md

@AGENTS.md

## Claude-specific notes

- Work on a `claude/*` branch and open a PR into `main`; never push to `main` directly.
  AI Studio commits to `main` often, so fetch and merge `origin/main` before pushing.
- Leave `docs/architecture.md` and `docs/design.md` to AI Studio unless the owner asks you to edit them.
- Keep `docs/data-model.md` in sync when a change touches storage (tables, columns, payload fields, local keys).
- Verify with `bun install && npx tsc --noEmit && npx vitest run && npx vite build`. The same checks run on every pull request (`.github/workflows/ci.yml`); unit tests live in `tests/`.
- To check the bundle for leaked secrets: build with dummy values
  (`VITE_GEMINI_KEY=LEAKCHECK npx vite build`) and `grep -r LEAKCHECK dist/` must find nothing.
