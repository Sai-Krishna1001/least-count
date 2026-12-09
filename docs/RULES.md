# Least Count — Rules

**Rules version:** 3  
**Status:** Frozen for this build. The implementation, server and tests treat this document as
authoritative.

---

## 1. Overview

Least Count is a real-time, server-authoritative, hidden-information card game for **2–6 players**.
Each player holds a private hand of **13 cards** dealt from two decks. On your turn you **drop** first,
then **pick**, or **show** a hand totalling 10 points or fewer. Players accumulate points across
rounds; the last player under the match target wins.

A round is not a race to empty your hand. It is a race to make your hand cheap enough to show before
someone else does.

## 2. Components

- **Two standard 52-card decks plus two printed jokers = 106 unique cards.**
- Card IDs are stable and never positional:
  - `d0-S-A`, `d1-H-10`, `d0-C-K`, …
  - `joker-0`, `joker-1`
  - `d0` and `d1` identify the deck; `S/H/D/C` are spades/hearts/diamonds/clubs.
- Card points:
  - Ace = **1**
  - 2–10 = **face value**
  - Jack, Queen, King = **10**
  - Printed joker = **0**
- Jokers have **no wild, meld, or substitution power**. They are simply zero-point cards.
- Suits do not matter for scoring, drops or shows.

## 3. Players, seats, and match start

- A table accepts **2–6 players**. Each table has a unique **six-digit table code**; the host shares
  the code or the invite link that contains it.
- Seats are numbered `0–5` in join order. Turn order is ascending seat order, wrapping from the
  highest occupied seat to the lowest, skipping eliminated players.
- The **host** is the first player to join. If the host leaves the lobby, the next connected player
  becomes host.
- Every player toggles **Ready**. The host may start the match only when there are 2–6 connected
  players and **all connected players are ready**.
- The host chooses the **match target** before the deal: **100, 150 or 200** points. The default is 100.
- When the match starts the room is **locked**; no new players may join. Reconnecting players reclaim
  their existing seat.
- A match starts with every player on **0 points**.

## 4. The deal

- The active player count is `N`. Every active player is dealt **13 cards**.
- One card is turned face up to start the **open pile**.
- One joker is placed on **top of the closed draw pile** before the first turn. The next player to
  draw from the closed deck therefore takes that joker.
- The rest of the shuffled 106-card deck becomes the **closed draw pile**.
- **Dealer for round 1 is seat 0.** The first turn belongs to the next active seat clockwise after
  the dealer.
- After each round the deal passes clockwise to the next active seat. The first turn of the new round
  belongs to the next active seat after the new dealer.
- The deck is reshuffled from scratch at the start of every round. Seeded, deterministic shuffling is
  defined in §11.

## 5. A turn

On your turn you either **show**, or **drop then pick**. Dropping three or more cards of one rank is
the only drop that ends the turn without a pick.

### 5.1 Drop

Drop **one card**, or a **group of cards sharing one rank**. A group may contain any number of cards
of that rank, and jokers form their own group. Suits never matter, and a joker may not join a
numbered group.

- Dropping **three or more cards of one rank** is a **set drop**. The cards go straight onto the open
  pile, your turn ends immediately, and you do not pick.
- Dropping **one or two cards** starts a **pending drop**. The cards are set aside face up and stay
  pending until you pick. They are not part of the open pile yet, so the previous open card remains
  available to take. You may not drop a second time.

### 5.2 Pick

After a one- or two-card drop you must pick exactly one card:

- the top card of the **closed draw pile** (hidden), or
- the top card of the **open pile** (face up).

The pending drop then joins the open pile face up, and your turn ends. Picking is mandatory after a
one- or two-card drop; you cannot pass.

If the closed draw pile is empty when you pick from it, the open pile is reshuffled:

- Keep the current top open card in place.
- Shuffle every other open-pile card into a new closed draw pile.
- If there is nothing to reshuffle, picking from the closed deck is not legal; you must take the open
  card instead. (This is unreachable with 106 cards and the configured hand sizes, but the server
  enforces it.)

### 5.3 Show

At the **start of your turn**, before dropping, you may **show** if the total of your hand is
**10 points or fewer**. A show ends the round immediately; there are no final turns.

A show is legal only at the start of your turn. If you have already dropped, finish the pick and wait
for your next turn.

## 6. Showing and scoring a round

Let `T(p)` be the point total of player `p`'s hand when the round ends.

### 6.1 Show succeeds

A show succeeds when **no other active player has a strictly lower total**. Ties for the lowest hand
are allowed; the shower does not need to be alone at the bottom.

- Every active player tied for the lowest total scores **0**.
- Every other active player scores **their own hand total**.

### 6.2 Show is wrong

A show is wrong when **at least one other active player has a strictly lower total**.

- The player who showed scores the **highest hand total among all active players** as their penalty.
  This is the highest total at the table, not necessarily their own.
- Every active player tied for the lowest total scores **0**.
- Every other active player scores **their own hand total**.

### 6.3 Turn-limit ending

A round that reaches its turn limit ends without a show:

- Every active player tied for the lowest total scores **0**.
- Every other active player scores **their own hand total**.
- No show penalty applies.

### 6.4 Turn limit

- Each round's limit is **20 completed turns per active player at the start of the round**.
  - 2 players → 40 turns
  - 3 players → 60 turns
  - 4 players → 80 turns
  - 5 players → 100 turns
  - 6 players → 120 turns
- The limit is checked after a turn-ending action (a completed drop-and-pick or a set drop). If it is
  reached, the round ends immediately.
- The limit guarantees every round terminates; it is part of the rules, not a test-only guard.

## 7. Elimination and match end

- After round scoring, add each player's round points to their cumulative score.
- Any active player whose cumulative score is **greater than or equal to the match target**
  (100, 150 or 200) is **eliminated**.
- Eliminated players keep their seat and final score, take no further turns, and are skipped in turn
  order and dealing.
- If **exactly one** active player remains, that player **wins the match**.
- If **no** active player remains (every remaining player crossed the target in the same round), the
  winner is the player with:
  1. the lowest cumulative score after the round, then
  2. the lowest round points, then
  3. the lowest hand total, then
  4. the lowest seat number.
- The match winner is recorded in the room state and shown to every player.

## 8. Between rounds

- When a round ends, all hands are revealed and the round result is shown.
- After an **8-second intermission** (server-configurable for tests), the next round is dealt
  automatically among the remaining active players. No host action is required.
- The match ends immediately after the result if the elimination rules above produce a winner.

## 9. Timeouts, disconnects, and bots

- **45-second turn timeout.** The server tracks one deadline per turn. If the current player has not
  completed the turn by the deadline, the server **auto-plays the turn atomically**:
  - If the hand total is 10 or less, show.
  - Otherwise drop the largest points-heavy group of three or more cards, if one exists; that set
    ends the turn with no pick.
  - Otherwise drop the most valuable same-rank pair (or both jokers when no pair exists); then pick
    the open card when it is worth 4 points or fewer, else pick from the closed deck.
  - Otherwise drop the highest-point card; then pick the open card when it is worth 4 points or
    fewer, else pick from the closed deck.
  - Ties are broken by more cards, then by card ID. Reshuffle rules from §5.2 apply.
- **60-second bot takeover.** If a player is disconnected for 60 continuous seconds, the server marks
  the seat **bot-controlled** and the bot plays that seat's turns. The human may still reconnect later
  (the reconnection window is 300 seconds) and immediately regains control; the bot flag clears.
- **Reconnection.** A dropped player has **300 seconds** to reconnect to the same seat. The client
  stores its reconnection token and retries automatically. A reconnecting player receives their
  private hand and the current public state; they never see another player's hand.
- **Explicit leave during a match** forfeits control of the seat to the bot for the rest of the
  match. The seat is not deleted mid-match because deleting it would corrupt turn order and scoring.
- **Explicit leave in the lobby** removes the player immediately. If the host leaves, the next
  connected player becomes host.

## 10. Information rules

- **Private:** the contents of every player's hand, the order of the closed draw pile, and the
  identities of face-down cards in the open pile.
- **Public:** player names, seats, scores, hand counts, whose turn it is, whose turn stage (drop or
  pick), the top open card, draw-pile count, open-pile count, eliminated/bot/connected flags,
  round results after a round ends, and the match winner.
- A player always sees their own hand. The server never sends another player's hand to a client.
  Hands are sent as targeted private messages, not stored in the shared room schema.
- Hands are revealed publicly only in the round result after the round ends.

## 11. Determinism and replay

- The engine is a pure function of `(configuration, seed, ordered actions)`.
- A seeded 32-bit PRNG (mulberry32) drives every shuffle. The PRNG state is part of the game state,
  so reshuffles are deterministic too.
- Replaying the recorded seed and action sequence produces byte-identical state. The server records
  the seed and action log for each match; the engine exposes a `replay()` entry point used by tests.
- All shuffles use Fisher–Yates. Card identity is always by card ID, never by array position.

## 12. Resolved rule decisions (explicit log)

| #   | Decision                         | Resolution                                                             |
| --- | -------------------------------- | ---------------------------------------------------------------------- |
| R1  | Deck composition                 | Two standard decks plus two jokers = 106 cards                         |
| R2  | Joker value and power            | 0 points; no wild/meld/substitution power                              |
| R3  | Hand size                        | Fixed 13 cards for every player count                                  |
| R4  | Deal shape                       | 13 cards each, one open card, one joker on top of the closed pile      |
| R5  | Turn options                     | Show, or drop then pick; a 3+ set drop ends the turn without a pick    |
| R6  | Drop cost                        | A 1–2 card drop is pending until the mandatory pick                    |
| R7  | Dropped card count               | Any number of one rank (or jokers); 3+ commits immediately             |
| R8  | When a show may be made          | Only at the start of your turn, with a hand total of 10 or fewer       |
| R9  | Tie for lowest on a show         | Allowed; tied lowest hands all score 0                                 |
| R10 | Wrong-show penalty               | The shower scores the highest hand total at the table                  |
| R11 | Non-shower round score           | Lowest hand(s) score 0; others score their own totals                  |
| R12 | Round termination                | Show, or 20 completed turns per active player                          |
| R13 | Match target                     | Host selects 100, 150 or 200 before the deal                           |
| R14 | Elimination threshold            | Cumulative score ≥ target, checked after each round                    |
| R15 | All remaining players eliminated | Tie-break by cumulative score, round points, hand total, seat          |
| R16 | Between-round control            | Automatic after 8 seconds                                              |
| R17 | Turn timeout                     | 45 seconds, server auto-plays a complete turn                          |
| R18 | Bot takeover                     | 60 seconds disconnected; reconnect window 300 seconds                  |
| R19 | Explicit mid-match leave         | Bot controls the seat for the rest of the match                        |
| R20 | Late join after start            | Rejected; room locks when the match starts                             |
| R21 | Deck exhaustion                  | Reshuffle the open pile except its top card; otherwise deck draw fails |
| R22 | Card identity                    | Stable IDs, never array positions                                      |
| R23 | Round dealer                     | Seat 0 for round 1; then next active clockwise                         |
| R24 | First turn                       | Next active seat after the dealer                                      |

## 13. Non-goals for this build

- No melds, runs, wild cards, or joker substitution.
- No betting, chips, or pot.
- No spectators or public room browser.
- No chat or voice.
- No persistent accounts, database, or match history across server restarts.
- No ranked matchmaking; tables are shared by link/code.
- No native APK; the web client is an installable, landscape-oriented PWA.

## 14. Worked scoring examples

**Show succeeds (2 players).** Shower total 8, opponent 22. Shower scores 0; opponent scores 22.

**Tie for lowest on a show (3 players).** Shower 9, other A 9, other B 20. The show is valid. Shower
and other A score 0; other B scores 20.

**Show is wrong (3 players).** Shower 14, other A 7, other B 19. The show is wrong. The shower scores
19 (the highest total); other A scores 0; other B scores 19.

**Turn limit (3 players).** Totals 10, 10, 30. Both 10s score 0; 30 scores 30.

**Elimination.** A player on 95 scores 12 for the round → 107 → eliminated at a 100 target.
