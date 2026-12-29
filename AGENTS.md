# Qalart

## Agent skills

### Issue tracker

Issues, specs, and Wayfinder maps are tracked in GitHub Issues (`bitt-ar/Qalart`) via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context domain model (`GLOSSARY.md` and `docs/adr/` at the repo root). See `docs/agents/domain.md`.

### Codebase graph (`graphify`)

This repository has a local AST knowledge graph at `graphify-out/` (gitignored; secrets and large static prototypes are excluded via `.graphifyignore`).

- When `graphify-out/graph.json` exists, query the graph **before** broad searches, greps, or full-file reads (and include this rule in codebase-exploring subagent prompts):
  - Precise lookups (`file:line`): `graphify def NAME`, `graphify callers NAME` (add `--depth 3` for transitive callers), `graphify callees NAME`, `graphify chain FROM TO`, `graphify importers FILE`, `graphify tests NAME`, or `graphify outline FILE`.
  - Feature/architecture questions: `graphify query "<question>"`, `graphify path "<A>" "<B>"`, `graphify explain "<concept>"`, or `graphify section "<heading>"` for Markdown docs.
  - Read raw source files only for the specific lines those commands return. Read `graphify-out/GRAPH_REPORT.md` only for broad architecture reviews.
- After modifying code files, run `graphify update .` (AST-only, local, zero LLM/token cost).
