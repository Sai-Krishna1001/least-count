"use client";

import { useEffect, useRef } from "react";

export function RulesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="modal rules-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rules-title"
      >
        <header className="modal-head">
          <div>
            <p className="eyebrow">Rules version 3</p>
            <h2 id="rules-title">How Least Count works</h2>
          </div>
          <button ref={closeRef} type="button" className="icon-button" onClick={onClose}>
            Close
          </button>
        </header>

        <div className="rules-body">
          <section>
            <h3>The goal</h3>
            <p>
              Each player holds thirteen cards drawn from two decks and two jokers. Shed high cards
              and get your hand total to <strong>10 or fewer</strong>, then show. Rounds add points
              to your score; the last player under the host&apos;s target wins the match.
            </p>
          </section>

          <section>
            <h3>One turn: drop, then pick</h3>
            <p>On your turn you first drop, then pick — or show instead.</p>
            <ol>
              <li>
                <strong>Drop.</strong> Lay down one card, a same-rank group, or three or more cards
                of one rank. Only one rank may be dropped at a time; jokers may be dropped together.
              </li>
              <li>
                <strong>Pick.</strong> After a one- or two-card drop, take the closed top card or
                the open card. The cards you dropped join the open pile when you pick.
              </li>
              <li>
                <strong>Set drop.</strong> Dropping three or more cards of one rank ends your turn
                without a pick.
              </li>
              <li>
                <strong>Show.</strong> Only at the start of your turn and only when your hand total
                is 10 or fewer.
              </li>
            </ol>
            <p className="rule-note">
              A round also ends after 20 turns per player. At that point the lowest hand scores zero
              and every other active player adds their hand total.
            </p>
          </section>

          <section>
            <h3>Showing and scoring</h3>
            <p>
              A show wins when no other active player holds a strictly lower total. Ties for the
              lowest hand are allowed. If another player is strictly lower, the show is wrong.
            </p>
            <div className="table-wrap">
              <table className="rules-table">
                <thead>
                  <tr>
                    <th scope="col">Outcome</th>
                    <th scope="col">Shower</th>
                    <th scope="col">Everyone else</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Show succeeds</td>
                    <td>0 points</td>
                    <td>Lowest hand scores 0; the rest score their totals</td>
                  </tr>
                  <tr>
                    <td>Show is wrong</td>
                    <td>Highest hand total</td>
                    <td>Lowest hand scores 0; the rest score their totals</td>
                  </tr>
                  <tr>
                    <td>Turn limit</td>
                    <td colSpan={2}>Lowest hand scores 0; the rest score their totals</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="rule-note">
              Card values: ace = 1, number cards = face value, jack / queen / king = 10, joker = 0.
              Suits do not matter and jokers are not wild.
            </p>
          </section>

          <section>
            <h3>Elimination and the match</h3>
            <p>
              Scores carry across rounds. A player whose score reaches the target is eliminated. The
              last player under the target wins. If the final round eliminates everyone, the lowest
              final score wins the tiebreak. The host picks a target of 100, 150 or 200 before the
              deal.
            </p>
          </section>

          <section>
            <h3>Time, privacy and fair play</h3>
            <ul className="rule-list">
              <li>
                Each turn has 45 seconds; the server plays a safe automatic turn when time runs out.
              </li>
              <li>A disconnected seat is covered by a bot after 60 seconds.</li>
              <li>
                A dropped player has five minutes to reclaim their seat. Leaving on purpose
                mid-match hands the seat to a bot.
              </li>
              <li>
                Your hand is sent only to your connection. The shared table state contains hand
                counts, never card identities.
              </li>
              <li>
                Every drop, pick and show is checked by the server. The browser cannot make an
                out-of-turn or illegal move.
              </li>
              <li>
                Seeds and actions are deterministic, so a finished match can be replayed from its
                seed and action log.
              </li>
            </ul>
          </section>
        </div>

        <footer className="modal-foot">
          <span>Two to six players · two decks and two jokers · no accounts</span>
          <button type="button" className="button button-brass" onClick={onClose}>
            Back to the table
          </button>
        </footer>
      </section>
    </div>
  );
}
