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
            <p className="eyebrow">Rules version 1</p>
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
              Keep the point total of the five cards in your hand as low as everyone else&apos;s.
              When you believe nobody at the table can beat your total, call{" "}
              <strong>Least Count</strong>. Rounds add points to your running score; the first
              player to reach 100 is out.
            </p>
          </section>

          <section>
            <h3>A turn, in order</h3>
            <ol>
              <li>
                <strong>Call or draw.</strong> At the very start of your turn, before touching the
                piles, you may call Least Count.
              </li>
              <li>
                <strong>Draw one card</strong> from the hidden deck or take the visible top card of
                the discard pile.
              </li>
              <li>
                <strong>Discard one card</strong>, returning your hand to five cards.
              </li>
            </ol>
            <p className="rule-note">
              A round also ends after 12 turns per player. At that point the lowest hand scores zero
              and every other active player adds their hand total.
            </p>
          </section>

          <section>
            <h3>Calling and scoring</h3>
            <p>
              A call only succeeds when your total is <em>strictly lower</em> than every other
              active hand. A tie for lowest fails. A failed caller is penalised.
            </p>
            <div className="table-wrap">
              <table className="rules-table">
                <thead>
                  <tr>
                    <th scope="col">Outcome</th>
                    <th scope="col">Caller</th>
                    <th scope="col">Everyone else</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Call succeeds</td>
                    <td>0 points</td>
                    <td>Their hand total</td>
                  </tr>
                  <tr>
                    <td>Call fails</td>
                    <td>Hand total + 20</td>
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
              Card values: ace = 1, number cards = face value, jack / queen / king = 10, joker = 20.
              Suits do not matter and there are no wild cards.
            </p>
          </section>

          <section>
            <h3>Elimination and the match</h3>
            <p>
              Scores carry across rounds. A player whose score reaches 100 is eliminated. The last
              player standing wins. If the final round eliminates everyone, the lowest final score
              wins the tiebreak.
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
                Every draw, discard and call is checked by the server. The browser cannot make an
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
          <span>Two to six players · one shared deck · no accounts</span>
          <button type="button" className="button button-brass" onClick={onClose}>
            Back to the table
          </button>
        </footer>
      </section>
    </div>
  );
}
