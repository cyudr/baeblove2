# CLAUDE.md

@AGENTS.md

## Claude-specific notes

Everything else (branches, file ownership, data-model updates, required checks) is in AGENTS.md above.

- AI Studio commits to `main` often: fetch and merge `origin/main` before pushing your `claude/*` branch.
- Run the checks as `bun install && npx tsc --noEmit && npx vitest run && npx vite build`.
- To check the bundle for leaked secrets: build with dummy values
  (`VITE_GEMINI_KEY=LEAKCHECK npx vite build`) and `grep -r LEAKCHECK dist/` must find nothing.
