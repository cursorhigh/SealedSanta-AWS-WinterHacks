"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "./AuthProvider";

export default function SiteHeader() {
  const { status, user, signOut } = useAuth();
  const pathname = usePathname();
  const onHome = pathname === "/";
  const onAccount = pathname === "/account";

  return (
    <header className="border-b border-ink/20 bg-paper/80 backdrop-blur-sm">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <Link
          href="/"
          className="group flex shrink-0 items-center gap-2.5 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
        >
          <Image
            src="/sealed-santa-logo.webp"
            alt=""
            width={512}
            height={512}
            sizes="44px"
            className="h-11 w-11 rounded-full transition-transform duration-300 ease-[var(--ease-out)] group-hover:-rotate-6"
          />
          <span className="font-display text-xl font-bold tracking-[-0.03em] text-ink">Sealed Santa</span>
        </Link>

        <div className="flex min-w-0 items-center gap-3 sm:gap-6">
          {status === "signedIn" && user !== null ? (
            <>
              <span className="hidden min-w-0 max-w-[18rem] truncate font-mono text-xs text-muted sm:inline">
                {user.email}
              </span>
              <Link
                href="/account"
                aria-current={onAccount ? "page" : undefined}
                className={`min-h-11 rounded-sm px-1 text-sm font-medium underline underline-offset-4 transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                  onAccount
                    ? "text-vermilion-deep decoration-vermilion"
                    : "text-ink decoration-ink/30 hover:decoration-ink"
                }`}
              >
                Account
              </Link>
              <button
                type="button"
                onClick={() => {
                  void signOut();
                }}
                className="min-h-11 rounded-sm px-1 text-sm font-medium text-ink underline decoration-ink/30 underline-offset-4 transition-colors duration-150 ease-out hover:decoration-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                Sign out
              </button>
            </>
          ) : status === "signedOut" && onHome ? (
            <>
              <a
                href="#how-it-works"
                className="hidden min-h-11 items-center rounded-sm px-1 text-sm font-medium text-muted transition-colors duration-150 ease-out hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:flex"
              >
                How it works
              </a>
              <a
                href="#start"
                className="btn flex min-h-11 items-center rounded-full border border-ink px-4 text-sm font-semibold text-ink hover:bg-ink hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                Sign in
              </a>
            </>
          ) : null}
        </div>
      </div>
    </header>
  );
}
