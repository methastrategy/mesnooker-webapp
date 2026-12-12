# meSnooker V2 — Master implementation plan
Date: 2026-12-09 | Branch: revamp/mesnooker-v2 | Production: main (protected by review process)

## Objective
Make table-side scoring fast and reliable on mobile, keep Thai club rules configurable, make every baht auditable, and retain existing sessions and history. Do not rebuild working components without a demonstrated reason.

## Baseline evidence
- Next.js 15, React 19, TypeScript, Tailwind v4, Zustand persistence, Neon/PostgreSQL auth dependencies; Vercel config. README still claims Supabase realtime and dependencies not present in package.json; verify actual behavior before advertising sync/export.
- src/lib/rules.ts: points 1–7; ball-count brown/black=2, others=1; README says pink/black. Default foul -4/-2 and miss -2/-1. Owner has confirmed the ball-count defaults; see SCORING_RULES_SPEC.md for detailed requirements.
- src/lib/money.ts: target-cycle signed score × rate; rounding flows individually and net separately can violate conservation. Missing/invalid targets can create unbalanced ledger. Optimizer assumes zero-sum and is greedy (at most n-1 transfers, not necessarily globally minimal).
- src/store/gameStore.ts: archived table fee subtracts equal shares from player balances without crediting a payer; optimizer cannot settle non-zero-sum balances. Need explicit actual payer(s) or external table recipient and exact rounding.
- CI already runs lint, tsc, Vitest, Next build and Playwright for PRs/main. Keep existing coverage.

## Phases and acceptance gates
### P0 — Baseline & safeguards (P0)
- [x] Inventory routes, domain code, documentation and CI workflow; identify initial defects.
- [x] Create isolated branch; preserve main and existing stored data.
- [ ] Record baseline commit, baseline CI outcomes, deployment/preview URL and open findings.
- [ ] Define supported player counts, 6/10/15-red variants, and house-rule matrix; use current implementation as compatibility baseline, not official competition rules.
Gate: reproducible baseline and decisions recorded.

### P1 — Rules & scoring (P0)
- [ ] Separate scoring rules from UI and persistence. Distinguish Thai target-cycle house rules from official point values; no implied full WPBSA compliance.
- [ ] Audit red/colour alternating, last red followed by free colour, respotting, ordered clearing, final black, ties, early end, free ball, foul, snooker hit/miss, skip/reverse/manual turn, break count and target rotation.
- [ ] Implement owner-confirmed black-only special multiplier (explicit black+white award or black foul; no extra ball removal or double penalty), with small independent star control, preview and atomic undo. Keep international mode separate.
- [ ] Validate custom values, score units, player counts/IDs and immutable frame/session rule snapshots; review mode/rate edits mid-frame. Preserve historical meaning.
- [ ] Test undo/redo including frame boundaries, reload, double tap, invalid events and rule changes. 
Gate: deterministic replay reproduces scores, balls, turn, break and frame status; old sessions readable.

### P2 — Financial ledger & settlement (P0)
- [ ] Normalize each monetary transaction to integer satang once, use same amount for debit and credit; validate rates, target IDs/cycle and finite values.
- [ ] Derive running ledger from completed frames; ensure no duplicate finalization and no silent missing targets; support negative scores.
- [ ] Separate winnings, table fees, who paid table, final balance and transfers. Split fee in whole satang with deterministic remainder; credit actual payer(s) or use explicit external recipient. Do not infer payer for legacy data. Show unresolved fee separately and block false settled states.
- [ ] Reconcile pending/partial/paid/reversed transfers with outstanding balances; avoid mutating paid obligations silently when fees or rules change; Cash settlement lists who pays whom from exact net balances; no QR generation.
- [ ] Test 2–8 players, fractional rates, zero/negative scores, fees 100/3, multiple payers, archived payments, reload, history exports and conservation.
Gate: internal ledger sums to zero including explicit external recipient if relevant; transfers reconcile every satang and paid status is auditable.

### P3 — Product flow and redesign (P1)
- [ ] Mobile-first design system: dark felt charcoal, restrained emerald action, amber financial highlight, semantic red/green with text, readable Thai/English numerals, consistent type/spacing; light mode only if justified by existing preferences.
- [ ] Home: resume match as primary; quick start, recent sessions, stats shortcut. Setup: players/roster → rule preset → rate/reds/order → review; expose advanced rules without clutter.
- [ ] Live match: fixed shooter/target and score; compact adaptive scoreboard (2–8 players, no horizontal page scroll), legal ball pad and accessible labelled balls, next-turn/undo reachable by thumb, foul/free-ball/miss in clear contextual actions; progressive disclosure for event log and money. Prevent accidental taps, show success/errors.
- [ ] Frame summary: winner/tie, breakdown, next frame vs end session; settlement: who pays whom, table payer selection, pending totals and optional cash payment records.
- [ ] History/stats/player/settings: searchable history, frame drilldown, export, clear money units, safe destructive actions and bilingual settings.
- [ ] Keep existing mascot only where appropriate, reduced motion, safe areas, touch targets >=44 CSS px where feasible; keyboard/focus, contrast and 320–430px responsive test, plus tablet/desktop.
Gate: common scoring action one tap; no layout overflow; all existing functional flows preserved; browser screenshots at representative widths.

### P4 — Data, security and performance (P1)
- [ ] Map local Zustand persistence, schema versions and migrations, auth routes, Neon DB and actual sync scope. Backup/export before migrations; no production database edits without verified backup/rollback.
- [ ] Audit server-side session checks, password hashing, rate limits, input validation, authorization, SQL parameterization, secrets, legacy payment identifiers, PWA caching of private responses; no secret values in logs.
- [ ] Verify offline/reload and service-worker cache invalidation; clarify single-device vs real-time sync. Avoid introducing a paid service or new dependencies without need.
- [ ] Measure bundle and interaction performance; remove dead code only after evidence; correct stale README/deploy docs.
Gate: backward-compatible data and security regression tests; no unverified claims about sync.

### P5 — Release & QA (P0 release gate)
- [ ] Add targeted Vitest regressions; full lint, tsc, unit, build and Playwright via existing CI.
- [ ] Review diff, run mobile and desktop journeys, verify Vercel preview if available, smoke test auth/setup/live/history/settlement and PWA.
- [ ] Open draft PR for CI/preview; fix failures; mark ready only after acceptance gates. Merge only after verified green CI and preview; verify actual production deploy and rollback plan.
- [ ] Maintain changelog, migration notes and test results. Do not claim passing tests or successful deployment before confirmed.

## Decision register
D01: owner confirmed brown/black=2, others=1; ordinary foul -2, final sole black foul -4, clean escape miss -1 even on final black, legal escape +1 from actual setter. Escape penalties also use the actual setter. A legal pot and its escape bonus are recorded together. In points mode with 3–8 players, deduct the foul from the striker against the striker's regular target. The positive black-and-white multiplier is limited to the final black. See the scoring specification for replay and two-player behavior.
D02: use exact satang ledger; no invented table payer.
D03: retain framework and working components, iterative redesign, mobile-first.
D04: isolated branch and draft PR; no main writes or production DB migration until verification.
D05: preserve historical data; never recalculate past rules without explicit migration.
D06: no new paid subscriptions or dependencies by default.

## Initial test cases
T01 point/ball modes and custom scores; T02 last red/clearance; T03 negative scores; T04 target cycle 2–8; T05 fractional-rate zero-sum; T06 missing target; T07 fee remainder/payer/external; T08 partial payment/undo; T09 reload/migration; T10 full match E2E; T11 320/360/390/430/tablet/desktop; T12 bilingual and keyboard; T13 auth/offline/cache; T14 build and preview.

## Execution status
Initial inspection and branch creation complete. All unchecked tasks are planned, not claimed complete. First implementation: exact per-transfer rounding and regression coverage, documentation alignment. Table fee model and broad redesign remain open.

### Owner clarification checkpoint
See [SCORING_RULES_SPEC.md](SCORING_RULES_SPEC.md). Implement in order: contextual final-black foul and UI parity; explicit black-only special outcomes and multiplier tests; event-level counterparty tracking; official scoring and foul/miss rules with existing multiplayer mapping reviewed; table-fee reconciliation; full redesign and QA. Preserve legacy settled frames. The owner confirmed the scoring discussion is sufficient to start; no automatic production merge before tests and preview verification.

### Revised execution order — replay and counterparty audit
1. Domain model first: keep immutable frame target cycle; define per-visit replay context and per-event counterparty, signed score, multiplier, actual ball transition. Persist with migration; preserve old frame history.
2. Money engine: compute ledger from explicit events for new versioned frames, validate all participants, use integer satang; legacy score-derived settlement only for legacy frames. Switch all live, end-frame, archive, concede and export paths together. Do not switch only the UI or double-count events and totals.
3. Turn state machine: normal visit → violation → next player's decision → optional replay visit → return to requester; final-black ending overrides. Integrate randomized next-frame ring already committed, and verify actual opener.
4. Contextual rules: sole-black foul -4, clean miss -1 only outside replay, black multiplier explicit; split international scoring and penalty awards from Thai house rules. Resolve official multiplayer point-to-money policy before claiming full compliance.
5. UI: context-only “ให้ [name] แทงต่อ” button beside turn controls after foul/miss; display temporary scoring opponent and return player, disable irrelevant escape actions; then redesign all routes. Existing hidden playAgain action only rewinds shooter and must be replaced or routed to the same validated state machine.
6. Add regression scenarios R01–R11 from scoring spec; complete CI + preview + mobile tests before merge. Existing commits for rotation and satang are unverified by CI; no production release yet.

### Reasonableness checks
- A temporary replay opponent must not change the previous or future normal ring. Score and transfer direction are distinct; one event has one effective counterparty.
- All monetary inflows equal outflows in satang; verify original penalty remains once, replay pot and replay foul are separate. Table fee is a separate obligation.
- A button cannot fix incorrect settlement; domain and ledger integration precede exposing the control.
- Full-ball visibility is physically arranged by players, not detected by the app. The house rule is distinct from international play again.
- Black-related multiplier never represents multiple physical pots. No stacking of penalties or re-opening a completed frame accidentally.


### Scope update — 2026-12-11
Owner clarified that players settle in cash. Remove PromptPay QR from the active settlement experience and its required E2E scenario. Keep game-only net balances and who-pays-whom visible immediately after ending a match; link to table fee adjustment and optional cash payment records. Do not confuse a finalized game with actual receipt of cash. Preserve existing financial validation and historical records; cash settlement regression must pass before release. Legacy PromptPay data/components may remain temporarily for compatibility until separately audited. No automatic money movement is required.
