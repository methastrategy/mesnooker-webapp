# meSnooker project review

Reviewed on 26 November 2026 against branch `feature/mesnooker-redesign`.

## Implemented

- Rebuilt the home page around starting or resuming a match, settlement, history and the existing stake calculator. Selected felt green, brass accents and Thai typography for table-side use.
- Fixed missing Tailwind mappings for border, muted text and primary foreground tokens, and self-referencing font variables. Added a Thai font, visible keyboard focus and reduced-motion configuration.
- Made history independently accessible during an active match. Old `/match?tab=history` links redirect to `/history`.
- Derived the pause summary from the persisted frame end time. Reloading an ended frame now preserves the summary. Resume and next-frame controls use existing store actions.
- Kept the scoring pad available on compact viewports through a scrollable match container. Isolated ticking clocks from the scoring controls and memoized event filtering.
- Prevented match keyboard shortcuts from intercepting focused buttons and other form controls. Displayed monetary amounts with fractional precision.
- Limited payment confirmation and PromptPay generation to finalized matches because running balances can change between frames. Live settlement shows completed-frame balances as a preview.
- Upgraded Next.js to 15.5.29 and patched production transitive packages. Restricted service-worker caching to public pages and assets, excluding login and API responses.
- Rejected malformed authentication request bodies, capped sign-in password length, and removed username fallback when validating the account associated with a session ID.
- Scoped factory reset to this app's persisted store.
- Preserved incoming origins in middleware redirects using the supported Next.js URL normalization setting. Browser verification caught localhost normalization separating localStorage from 127.0.0.1 sessions.

## Verification

- Production build passed, including TypeScript validation.
- ESLint passed. Existing unit suite passed all 76 tests.
- Production dependency audit returned zero known vulnerabilities.
- Chromium checks passed for Thai fonts, language switching, keyboard focus and stake calculation.
- Checked horizontal fit and reachable controls at widths 360, 375, 667, 1024 and 1440 pixels.
- Verified a keyboard red-ball pot, frame end, reload, resume, history access during a live session, final settlement QR generation, payment persistence and clipboard copying.
- Verified public-page offline loading, interactive offline calculation, exclusion of login/API cache entries and HTTP 400 for null authentication bodies.
- Visually inspected home and match screenshots. Full WCAG certification, frame-rate profiling and physical-device testing remain unverified.

## Follow-up verification

- The updated Chromium E2E suite passed 12 tests, including a full frame, four-player rotation, multi-viewport layouts, post-session settlement and PromptPay editing.
- PostgreSQL-compatible isolated WASM testing verified 20 concurrent atomic counter increments and reset after expiry. Neon network integration, Vercel trusted-header behavior and account lifecycle still require a dedicated test deployment and database.
- Authentication limits use a shared Neon table. The runtime database role requires permission to create that table; all sign-in attempts count toward the limit.
- User-facing PromptPay controls and settlement statuses now follow the selected language. Inherited match summaries and some validation messages still contain mixed languages.
- The README still contains older Supabase realtime claims and should be reconciled with the current implementation. The development dependency audit reported advisories in the Vitest toolchain; the production dependency audit passed.

## Generated asset

The built-in ImageGen tool produced `public/snooker-table.webp` (about 83 KB). The prompt requested a photorealistic, low-angle tournament snooker table with bottle-green baize, unnumbered red balls, an ivory cue ball, a cue, brass and wood rails, restrained tungsten lighting, dark edges and no people, text or logos.
