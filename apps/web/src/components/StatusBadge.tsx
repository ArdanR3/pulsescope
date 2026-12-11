import type { ServiceHealthStatus } from "@/lib/dashboard";

export function ServiceStatusBadge({ status }: { status: ServiceHealthStatus }) {
  if (status === "DOWN") {
    return (
      <span className="badge badge-down">
        <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
          <rect x="1" y="1" width="6" height="6" rx="1.2" fill="currentColor" />
        </svg>
        DOWN
      </span>
    );
  }

  if (status === "SLOW") {
    return (
      <span className="badge badge-slow">
        <svg width="9" height="8" viewBox="0 0 9 8" aria-hidden="true">
          <path d="M4.5 0.5L8.5 7.5H0.5L4.5 0.5Z" fill="currentColor" />
        </svg>
        SLOW
      </span>
    );
  }

  if (status === "UP") {
    return (
      <span className="badge badge-up">
        <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
          <circle cx="4" cy="4" r="3.2" fill="currentColor" />
        </svg>
        UP
      </span>
    );
  }

  return (
    <span className="badge badge-neutral">
      <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
        <rect x="1" y="3.2" width="6" height="1.6" rx="0.8" fill="currentColor" />
      </svg>
      BELUM ADA DATA
    </span>
  );
}

export function IncidentStatusBadge({ status }: { status: "OPEN" | "RESOLVED" }) {
  if (status === "OPEN") {
    return (
      <span className="badge badge-down">
        <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
          <rect x="1" y="1" width="6" height="6" rx="1.2" fill="currentColor" />
        </svg>
        OPEN
      </span>
    );
  }

  return (
    <span className="badge badge-up">
      <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
        <circle cx="4" cy="4" r="3.2" fill="currentColor" />
      </svg>
      RESOLVED
    </span>
  );
}
