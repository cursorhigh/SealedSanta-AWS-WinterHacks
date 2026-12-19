import AnimatedDisclosure from "./AnimatedDisclosure";

interface PreviewNoticeProps {
  heading?: "h1" | "h2";
}

export default function PreviewNotice({ heading = "h2" }: PreviewNoticeProps) {
  const Heading = heading;
  return (
    <section className="rounded-sm border border-line bg-card p-6 sm:p-8" aria-labelledby="preview-heading">
      <Heading id="preview-heading" className={heading === "h1" ? "display-lg" : "display-md"}>
        This is a preview copy
      </Heading>
      <p className="body-copy mt-3 text-muted">
        Sealed Santa isn&apos;t connected to sign-in and its backend here, so exchanges are switched off.
      </p>
      <AnimatedDisclosure
        className="mt-4 text-sm text-muted"
        triggerClassName="min-h-11 items-center gap-2 font-medium text-ink"
        chevronClassName="h-4 w-4 shrink-0"
        summary={<span>Setup details</span>}
      >
        <p className="mt-2 max-w-[65ch] leading-6">
          Set <code className="rounded-sm bg-paper px-1 py-0.5 font-mono text-xs text-ink">NEXT_PUBLIC_USER_POOL_ID</code> and{" "}
          <code className="rounded-sm bg-paper px-1 py-0.5 font-mono text-xs text-ink">NEXT_PUBLIC_CLIENT_ID</code> for the
          browser, and{" "}
          <code className="rounded-sm bg-paper px-1 py-0.5 font-mono text-xs text-ink">SEALED_SANTA_API_URL</code> on the
          server. See docs/DEPLOY.md.
        </p>
      </AnimatedDisclosure>
    </section>
  );
}
