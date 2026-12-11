"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const NAV_ITEMS = [
  { href: "/", label: "Anatomi" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/incidents", label: "Insiden" },
  { href: "/settings", label: "Pengaturan" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isLanding = pathname === "/";

  return (
    <>
      <a href="#main-content" className="skip-link">
        Langsung ke konten utama
      </a>
      <header className="topbar">
        <div className="topbar-inner">
          <Link href="/" className="brand">
            pulsescope<span className="brand-dot">.</span>
          </Link>

          <nav className="nav-pill-track" aria-label="Navigasi utama">
            {NAV_ITEMS.map((item) => {
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : item.href === "/dashboard"
                    ? pathname === "/dashboard" || pathname.startsWith("/services/")
                    : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="nav-link"
                  aria-current={isActive ? "page" : undefined}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="topbar-actions">
            {isLanding ? (
              <Link href="/dashboard" className="btn btn-primary btn-compact">
                Buka Dashboard <span aria-hidden="true">→</span>
              </Link>
            ) : (
              <Link href="/settings?wizard=1" className="btn btn-primary btn-compact">
                + Tambah Target
              </Link>
            )}
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className={`page-container${isLanding ? " is-landing" : ""}`}
      >
        {children}
      </main>
    </>
  );
}
