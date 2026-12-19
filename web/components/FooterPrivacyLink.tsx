"use client";

import { useRouter } from "next/navigation";
import type { MouseEvent } from "react";

const linkClass =
  "inline-flex min-h-11 w-fit items-center font-mono text-xs uppercase tracking-[0.12em] text-paper underline decoration-paper/40 underline-offset-4 transition-colors hover:decoration-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper";

export default function FooterPrivacyLink() {
  const router = useRouter();

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (document.getElementById("privacy") === null) {
      event.preventDefault();
      router.push("/#privacy");
    }
  }

  return (
    <a href="#privacy" onClick={handleClick} className={linkClass}>
      How your privacy works
    </a>
  );
}
