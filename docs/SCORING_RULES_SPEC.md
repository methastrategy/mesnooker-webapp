# Scoring rules specification — owner confirmation, 2026-12-09

This supersedes the pending default-ball-value question (D01) in the V2 master plan. This is a specification, not a claim that the engine implements it yet.

## 1. International points mode
Legal pot values: red 1, yellow 2, green 3, brown 4, blue 5, pink 6, black 7.
Follow official snooker rules for scoring, fouls, free ball and foul-and-a-miss. Fouls award the opponent penalty points, generally the higher applicable value of ball on/ball involved with a minimum of 4 and maximum of 7, subject to specific official foul provisions. Do not subtract a fixed 4 from striker or award an automatic +1 for a legal snooker escape in international mode. A legal escape with no pot does not itself score. Foul-and-a-miss is not a separate flat -2 penalty.
Source: https://www.worldsnooker.com/rules/fouls-and-penalty-points/
For multiplayer Thai target-cycle money games using international point values, the mapping of official opponent awards to the existing monetary target cycle must be explicitly defined; the official two-player rules alone do not define that mapping.

## 2. Owner's house ball-count mode
Red, yellow, green, blue, pink = 1; brown and black = 2. Normal foul = -2, except an actual foul when only the final black remains on the table = -4. A foul while black is the ball on but other object balls remain = -2. The clean no-contact snooker escape exception remains -1 even on the final black.
When a player is snookered:
- Successfully hits the correct ball legally: +1, collected specifically from the actual player who laid the snooker (normally the previous shooter).
- Misses every object ball, no wrong-colour contact, cue ball not pocketed, no other foul: -1 only.
- Wrong ball first contact or cue ball pocketed while attempting escape: -2 only, or -4 if only final black remains (not -1 plus a foul).
- If other fouls occur, treat as normal foul; actual foul on the final sole black uses -4 rather than -2. Clean no-contact escape with no other foul remains -1 even on final black. Do not stack penalties.
These are house rules, not official WPBSA scoring.

## 3. Audit findings and implementation requirements
- src/lib/rules.ts already has correct brown/black defaults and -2 foul/-1 miss for ball mode. README discrepancy was corrected in prior commit.
- src/store/gameStore.ts snookerHit and applyScoring use fixed targetCycle rather than explicitly recording who laid the snooker. This is unsafe when actual previous shooter differs (reverse/skip/manual changes). Track actual setter ID, use that ID on the event and monetary posting; do not change unrelated pot targets.
- Current frame money primarily aggregates scores by player and fixed target; exceptional counterparty requires event-level ledger or equivalent separately reconciled adjustment to avoid misallocation or double counting.
- Points mode existing fixed -4 and -2 miss and shared +1 solve behavior need separate international rules path and official penalty recipient.
- UI: distinguish legal escape +1, clean miss -1, escape foul -2 / final-black foul -4; prevent stacking penalties for one shot. International mode must not expose house-only bonus as official scoring.
- Verify undo/redo, reverse, skip, manual shooter, frame restart, reload, and historical compatibility.
- Open questions: recipient of -1/-2 house penalties if setter differs from normal money target; whether legal escape plus pot earns both; how international scoring interacts with multiplayer monetary target cycle. Do not invent answers or change legacy settled history.

## Test scenarios
B01: every ball value; B02: normal foul -2; B03: legal escape +1 with explicit setter; B04: clean no-contact miss -1; B05: wrong ball first -2; B06: in-off -2; B07: wrong contact + in-off one -2; B08: setter differs from fixed target; B09: undo/reload restores exact money and state; B10: actual foul with only final black remaining -4; B11: foul when black is on but other object balls remain -2; B12: clean no-contact escape on final black -1; B13: actual escape foul on final black -4 (apply final-black rule, no stacking).
P01: legal ball values 1..7; P02: standard foul on red min 4; P03: foul involving blue 5, pink 6, black 7 where applicable; P04: legal escape without pot scores 0; P05: foul-and-a-miss not an additional independent penalty; P06: official opponent receives penalty points.

## 4. Black-ball special multiplier — owner-confirmed scope (2026-12-09)
- This is an agreed house-rule score adjustment, not batch recording of multiple actual shots. Restrict the multiplier UI to the black-ball scoring action and the relevant black-ball foul action; no multiplier on ordinary balls or unrelated actions.
- Normal tap = ×1. Small independently tappable star/dot opens ×2 / ×3 / ×4 / ×5 (the previously proposed range, with ×2–×4 explicitly exemplified by owner). Show signed score preview; cancel is a no-op. Factor resets after the action.
- House ball-count mode: black pot base +2; agreed special case of black and cue ball both pocketed may award the striker +2 × factor under the house agreement, rather than the standard in-off foul outcome. E.g. ×2 = +4, ×3 = +6, ×4 = +8. Represent this as an explicit special event, not a legal ordinary pot.
- For a black-related foul apply the existing base penalty for the table state: −2 while other object balls remain, −4 when only final black remains. Multiply only when agreed: e.g. final black foul ×2 = −8, ×3 = −12, ×4 = −16. A clean snooker escape miss remains −1 and is not a foul multiplier.
- Do not silently combine a positive special pot award and a separate negative foul for the same shot. Record one explicit chosen outcome. A black pot consumes/respot black according to the actual table phase once only, regardless of factor. Cue ball does not count as an object ball.
- Keep international mode standard by default: black plus cue ball pocketed is a foul, not a +7 pot; any optional house override must be clearly distinguished from official rules. Owner has not explicitly extended these special multipliers to international mode.
- Record base value, factor, signed amount, outcome, actual ball-state transition and counterparty in the event/ledger; one atomic undo. Verify final-black frame closure and money before enabling.
- Open detail: whether special black-and-white positive award is available at every black pot or only on final black; keep it explicitly user-selected, never automatic. Recipient mapping of exceptional penalties remains as in section 3 pending confirmation.
- Tests: normal black pot +2, special black+white ×2/3/4/5, black foul with other balls vs final sole black ×2/3/4/5, no penalty stacking, only one physical ball transition, cancel and undo, money reconciliation, standard-mode isolation, mobile tap isolation.

## 5. Next-frame order — owner confirmed
- The player who pots the final black or commits the frame-ending foul on final black opens the next frame.
- Randomly draw the entire remaining order with that opener fixed; reject cycles in which any player targets the same player as in the immediately preceding frame. This also prevents any player being targeted by the same player.
- With two players repeating is unavoidable; with three players only the reversed cycle is valid. With four or more randomly select among valid orders, not a fixed rotation.
- Historical frame target cycles remain unchanged. For non-black manual endings retain the existing opener-selection flow until separately reviewed.
- Implemented nextFrameOrder in rules.ts and wired newFrame to it; regression tests cover 2–8 players and all opener positions. CI and integration behavior remain to be verified.

## 6. Request replay / ให้คนเดิมแทงต่อ — owner-confirmed house rule
- In a normal A → B → C turn ring, when A incurs a foul or clean snooker miss and B is the next entitled shooter, B may request A to shoot again. Keep the original penalty exactly once under its original counterparty.
- Record an explicit replay request: frame ID, original violation event ID, offending shooter A, requesting player B. The temporary scoring counterparty for A's entire replay visit is B, not A's normal target C. Do not mutate the frame's target cycle.
- A pots red +1: B pays A one unit. A pots brown/black +2: B pays A two units. A fouls: A pays B two units, or four when only final black remains, subject to explicit black multiplier. A's consecutive legal pots continue the same replay visit.
- The table is manually opened by the players so A has full-ball access to both extreme edges. This is a house rule, not automatic movement in the app or an official international rule. A replay visit has no clean escape -1 or solve +1: a no-contact shot is a normal foul. Hide those escape options in this context and enforce the same rule in keyboard/store/API paths.
- When A finishes without ending the frame (misses a pot legally, or fouls), return the turn to B, never C. B may request another replay after a new qualifying violation. The frame-ending black rule overrides the return-to-B flow: A becomes the next-frame opener.
- Show a prominent contextual button on the live match page only while B is eligible: “ให้ A แทงต่อ / Ask A to play again”. Show “A แทงแทน · ได้เสียกับ B” while active, current target, and “จบตา → B”. Keep advanced menu access consistent; do not let an old violation be reused after a legal shot/turn or frame change.
- Persist replay context, original/return shooter IDs and monetary counterparty in immutable event records; include context in undo/redo and resume state. All balance displays and frame finalization paths must use actual event counterparties. Do not infer from current order after the fact.
- Reuse the official play-again concept only where appropriate in international mode, but never apply the house full-ball repositioning, negative-ball scoring or special monetary counterparty automatically. Official foul options allow play from position left and, after foul-and-miss, possible restoration of the original position; consult https://www.worldsnooker.com/rules/fouls-and-penalty-points/ .
- Proposed UX behavior: after A's legal non-pot during replay, B resumes, no new penalty. Do not manually move/alter tracked ball inventory merely because table was opened.
- Acceptance examples (unit rate 10 THB, normal ring A targets C): original A foul -2 → A pays C 20; replay A pots red +1 → B pays A 10; replay A foul -2 → A pays B 20; combined net A -30, B +10, C +20, sum zero. Original foul is not reassigned.
- Tests R01 eligibility immediately after foul/miss; R02 multi-pot replay credits B only; R03 foul or no contact uses full contextual penalty, no -1; R04 end turn returns B; R05 repeated request only after a fresh foul; R06 final black ends frame, opener A; R07 undo/redo/reload restores IDs, scoring and return turn; R08 skip/manual/reverse invalidation; R09 original violation and replay money conserved in every live/history/settlement path; R10 ordinary play untouched; R11 international mode isolated.
