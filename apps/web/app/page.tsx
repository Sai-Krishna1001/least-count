import { ServerStatus } from "./server-status";

export default function HomePage() {
  return (
    <main className="shell">
      <header className="masthead">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            ♠
          </span>
          <span className="brand-name">Least Count</span>
        </div>
        <ServerStatus />
      </header>

      <section className="hero">
        <p className="eyebrow">Two to six players · hidden hands · one table</p>
        <h1>
          Keep your count low.
          <br />
          <em>Call it before someone else does.</em>
        </h1>
        <p className="lede">
          A real-time card table where every move is checked by the server. Share a link, take a
          seat, and play a full match from your desktop or phone.
        </p>
      </section>
    </main>
  );
}
