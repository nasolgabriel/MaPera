# stores/

Pinia stores (`ledger`, `lock`, `nav`, `onboarding`, `theme`) that wire repositories and pure `domain/` functions into reactive UI state.

`ledger.ts` composes modular slices under `stores/ledger/` (`budgetSlice.ts`, `savingsGrowthSlice.ts`, `statsSlice.ts`, `mutations.ts`, `helpers.ts`).

Business formulas belong in `../domain/`, and raw SQL queries belong in `../db/repositories/`. See [Architecture](../../../../docs/architecture.md).
