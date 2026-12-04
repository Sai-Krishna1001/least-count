"use client";

import { useEffect, useState } from "react";

const SERVER_URL = process.env.NEXT_PUBLIC_GAME_SERVER_URL ?? "http://localhost:2567";

type Status = "checking" | "online" | "offline";

export function ServerStatus() {
  const [status, setStatus] = useState<Status>("checking");

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function check() {
      try {
        const response = await fetch(`${SERVER_URL}/health`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!cancelled) {
          setStatus(response.ok ? "online" : "offline");
        }
      } catch {
        if (!cancelled) {
          setStatus("offline");
        }
      }
    }

    void check();
    const timer = window.setInterval(check, 5000);

    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(timer);
    };
  }, []);

  const label =
    status === "online"
      ? "Table server online"
      : status === "offline"
        ? "Table server offline"
        : "Checking table server";

  return (
    <span className={`status status-${status}`} role="status" aria-live="polite">
      <span className="status-dot" aria-hidden="true" />
      {label}
    </span>
  );
}
