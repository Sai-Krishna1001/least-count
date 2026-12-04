"use client";

import type { ReactNode } from "react";
import type { ConnectionStatus } from "./use-game";

const AVATAR_TONES = ["a", "b", "c", "d", "e", "f"] as const;

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts.at(-1)![0] ?? ""}`.toUpperCase();
}

export function Avatar({
  name,
  seat,
  muted = false,
  size = "normal",
}: {
  name: string;
  seat: number;
  muted?: boolean;
  size?: "normal" | "small" | "large";
}) {
  return (
    <span
      className={`avatar avatar-${AVATAR_TONES[((seat % 6) + 6) % 6]} avatar-${size} ${
        muted ? "avatar-muted" : ""
      }`}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

export type BadgeTone = "neutral" | "good" | "warn" | "bad" | "brass";

export function Badge({ tone = "neutral", children }: { tone?: BadgeTone; children: ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function ConnectionPill({ status, testId }: { status: ConnectionStatus; testId?: string }) {
  const label =
    status === "connected"
      ? "At the table"
      : status === "reconnecting"
        ? "Reconnecting…"
        : status === "offline"
          ? "Disconnected"
          : status === "connecting"
            ? "Connecting…"
            : "Offline";
  return (
    <span
      className={`connection-pill connection-${status}`}
      role="status"
      aria-live="polite"
      data-testid={testId}
    >
      <span className="connection-dot" aria-hidden="true" />
      {label}
    </span>
  );
}

export function formatCountdown(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1_000));
  if (seconds >= 60) {
    const minutes = Math.floor(seconds / 60);
    const rest = seconds % 60;
    return `${minutes}:${String(rest).padStart(2, "0")}`;
  }
  return `${seconds}s`;
}

export function SectionTitle({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="section-title">
      <p className="eyebrow">{eyebrow}</p>
      <h2>{title}</h2>
      {children ? <p className="section-note">{children}</p> : null}
    </div>
  );
}
