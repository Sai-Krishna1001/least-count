# Least Count — Rules

**Rules version:** 1
**Status:** Frozen for this build. The prompt supplied to the engineering team was truncated after the card-point table, so every rule below marked _(resolved)_ is an explicit, documented interpretation rather than an invention hidden in code. The implementation and tests treat this document as authoritative.

---

## 1. Overview

Least Count is a real-time, server-authoritative, hidden-information card game for **2–6 players**. Each player holds a private hand of five cards. On your turn you either **call "Least Count"** or **draw one card and discard one card**, trying to end the round with the lowest hand total. Players accumulate penalty points across rounds; the last player not eliminated wins the match.

## 2. Components

- **Two standard 52-card decks plus four printed jokers = 108 unique cards.**
- Card IDs are stable and never positional:
  - `d0-S-A`, `d1-H-10`, `d0-C-K`, …
  - `joker-0`, `joker-1`, `joker-2`, `joker-3`
  - `d0` and `d1` identify the deck; `S/H/D/C` are spades/hearts/diamonds/clubs.
- Card points:
  - Ace = **1**
  - 2–10 = **face value**
  - Jack, Queen, King = **10**
  - Printed joker = **20** _(resolved: the prompt was truncated at "printed"; jokers are deliberately high so they are hot potatoes rather than automatic keeps.)_
- Jokers have **no wild, meld, or substitution power** in this ruleset. They are simply 20-point cards. _(resolved)_

## 3. Players, seats, and match start

- A table accepts **2–6 players**.
- Seats are numbered `0–5` in join order. Turn order is always ascending seat order, wrapping from the highest occupied seat to the lowest, skipping eliminated players.
- The **host** is the first player to join. If the host leaves the lobby, the next connected player becomes host.
- Every player toggles **Ready**. The host may start the match only when there are 2–6 connected players and **all connected players are ready**.
- When the match starts the room is **locked**; no new players may join. Reconnecting players reclaim their existing seat.
- A match starts with every player on **0 penalty points**.

## 4. The deal

- The active player count is `N`. Every active player is dealt **5 cards**. _(resolved: a fixed five-card hand keeps the count readable on mobile and makes the 2–6 player range uniform.)_
- The remainder of the shuffled 108-card deck becomes the **draw pile**.
- The top card of the draw pile is flipped face up to start the **discard pile**.
- **Dealer for round 1 is seat 0.** The first turn belongs to the next active seat clockwise after the dealer.
- After each round the deal passes clockwise to the next active seat. The first turn of the new round belongs to the next active seat after the new dealer.
- The deck is reshuffled from scratch at the start of every round. Seeded, deterministic shuffling is defined in §11.

## 5. A turn

On your turn you must do exactly one of the following:

### 5.1 Call "Least Count"

- You may call **only at the start of your turn, before drawing**. A call ends the round immediately; there are no final turns.
- You may call regardless of your hand total. There is no minimum or maximum threshold; the call is a judgement about the hidden hands.
- The call is **successful only if your hand total is strictly lower than every other active player's hand total**. A tie for lowest is a failed call.

### 5.2 Draw and discard

1. **Draw one card**, either:
   - the top card of the **draw pile** (hidden), or
   - the top card of the **discard pile** (face up).
2. **Discard exactly one card** from your hand face up onto the discard pile.

You may not pass, draw twice, discard without drawing, or discard a card you do not hold. Your hand returns to five cards at the end of the turn.

If the draw pile is empty when a player chooses to draw from it, the discard pile is reshuffled:

- Keep the current top discard card in place.
- Shuffle every other discard card into a new draw pile.
- If there is nothing to reshuffle, drawing from the draw pile is not a legal action; the player must draw from the discard pile. (This is unreachable with 108 cards and five-card hands, but the server enforces it.)

## 6. Calling and scoring a round

Let `T(p)` be the point total of player `p`'s five-card hand.

### 6.1 Successful call

If the caller's total is strictly lower than every other active player's total:

- The caller scores **0** for the round.
- Every other active player scores **their own hand total**.

### 6.2 Failed call

If at least one other active player has a total less than or equal to the caller's total:

- The caller scores **their hand total + 20 penalty points**.
- Among the **other** active players, every player tied for the lowest total scores **0**.
- Every remaining active player scores **their own hand total**.

### 6.3 Turn-limit ending

A round that reaches its turn limit ends without a call:

- Every active player tied for the lowest total scores **0**.
- Every other active player scores **their own hand total**.
- No caller penalty applies.

### 6.4 Turn limit

- Each round's limit is **12 completed turns per active player at the start of the round**.
  - 2 players → 24 turns
  - 3 players → 36 turns
  - 4 players → 48 turns
  - 5 players → 60 turns
  - 6 players → 72 turns
- The limit is checked after a discard. If it is reached, the round ends immediately.
- The limit guarantees every round terminates; it is part of the rules, not a test-only guard.

## 7. Elimination and match end

- After round scoring, add each player's round points to their cumulative score.
- Any active player whose cumulative score is **100 or more** is **eliminated**.
- Eliminated players keep their seat and final score, take no further turns, and are skipped in turn order and dealing.
- If **exactly one** active player remains, that player **wins the match**.
- If **no** active player remains (all remaining players crossed 100 in the same round), the winner is the player with:
  1. the lowest cumulative score after the round, then
  2. the lowest round points, then
  3. the lowest hand total, then
  4. the lowest seat number.
- The match winner is recorded in the room state and shown to every player.

## 8. Between rounds

- When a round ends, all hands are revealed and the round result is shown.
- After an **8-second intermission** (server-configurable for tests), the next round is dealt automatically among the remaining active players. No host action is required.
- The match ends immediately after the result if the elimination rules above produce a winner.

## 9. Timeouts, disconnects, and bots

- **45-second turn timeout.** The server tracks one deadline per turn. If the current player has not completed the turn (call, or draw + discard) by the deadline, the server **auto-plays the turn**:
  - If the hand total is 8 or less, call.
  - Otherwise draw from the discard pile when its top card is strictly lower than the highest card in hand; otherwise draw from the draw pile.
  - Then discard the highest-point card in hand, breaking ties by card ID.
  - The auto-play is atomic: it never leaves a half-finished turn.
- **60-second bot takeover.** If a player is disconnected for 60 continuous seconds, the server marks the seat **bot-controlled** and the bot plays that seat's turns. The human may still reconnect later (the reconnection window is 300 seconds) and immediately regains control; the bot flag clears.
- **Reconnection.** A dropped player has **300 seconds** to reconnect to the same seat. The client stores its reconnection token and retries automatically. A reconnecting player receives their private hand and the current public state; they never see another player's hand.
- **Explicit leave during a match** forfeits control of the seat to the bot for the rest of the match. The seat is not deleted mid-match because deleting it would corrupt turn order and scoring.
- **Explicit leave in the lobby** removes the player immediately. If the host leaves, the next connected player becomes host.

## 10. Information rules

- **Private:** the contents of every player's hand, the order of the draw pile, and the identities of face-down discard cards.
- **Public:** player names, seats, scores, hand counts, whose turn it is, the top discard card, draw-pile count, discard-pile count, eliminated/bot/connected flags, round results after a round ends, and the match winner.
- A player always sees their own hand. The server never sends another player's hand to a client. Hands are sent as targeted private messages, not stored in the shared room schema.
- Hands are revealed publicly only in the round result after the round ends.

## 11. Determinism and replay

- The engine is a pure function of `(configuration, seed, ordered actions)`.
- A seeded 32-bit PRNG (mulberry32) drives every shuffle. The PRNG state is part of the game state, so reshuffles are deterministic too.
- Replaying the recorded seed and action sequence produces byte-identical state. The server records the seed and action log for each match; the engine exposes a `replay()` entry point used by tests.
- All shuffles use Fisher–Yates. Card identity is always by card ID, never by array position.

## 12. Resolved rule decisions (explicit log)

| #   | Decision                             | Resolution                                                           |
| --- | ------------------------------------ | -------------------------------------------------------------------- |
| R1  | Joker point value (prompt truncated) | 20 points; no wild/meld power                                        |
| R2  | Hand size                            | Fixed 5 cards for every player count                                 |
| R3  | When a call may be made              | Only at the start of your turn, before drawing                       |
| R4  | Tie for lowest on a call             | Caller fails; ties are not wins                                      |
| R5  | Failed-call penalty                  | Hand total + 20                                                      |
| R6  | Non-callers' round score             | Own hand total, except lowest non-caller(s) score 0 on a failed call |
| R7  | Round termination                    | Call, or 12 completed turns per active player                        |
| R8  | Elimination threshold                | Cumulative score ≥ 100, checked after each round                     |
| R9  | All remaining players eliminated     | Tie-break by cumulative score, round points, hand total, seat        |
| R10 | Between-round control                | Automatic after 8 seconds                                            |
| R11 | Turn timeout                         | 45 seconds, server auto-plays a complete turn                        |
| R12 | Bot takeover                         | 60 seconds disconnected; reconnect window 300 seconds                |
| R13 | Explicit mid-match leave             | Bot controls the seat for the rest of the match                      |
| R14 | Late join after start                | Rejected; room locks when the match starts                           |
| R15 | Deck exhaustion                      | Reshuffle discard (except top); if impossible, deck draw is illegal  |
| R16 | Card identity                        | Stable IDs, never array positions                                    |
| R17 | Round dealer                         | Seat 0 for round 1; then next active clockwise                       |
| R18 | First turn                           | Next active seat after the dealer                                    |

## 13. Non-goals for this build

- No melds, runs, sets, wilds, or joker substitution.
- No betting, chips, or pot.
- No spectators or public room browser.
- No chat or voice.
- No persistent accounts, database, or match history across server restarts.
- No ranked matchmaking; tables are shared by link/code.
- No native mobile apps; the web client is responsive.

## 14. Worked scoring examples

**Call succeeds (2 players).** Caller total 12, opponent 20. Caller scores 0; opponent scores 20.

**Call fails (2 players).** Caller total 20, opponent 12. Caller scores 40 (20 + 20); opponent scores 0.

**Tie for lowest (3 players).** Caller 15, other A 15, other B 30. Call fails. Caller scores 35; other A scores 0; other B scores 30.

**Successful call (3 players).** Caller 10, other A 20, other B 30. Caller scores 0; others score 20 and 30.

**Turn limit (3 players).** Totals 10, 10, 30. Both 10s score 0; 30 scores 30.

**Elimination.** A player on 95 scores 12 for the round → 107 → eliminated.
