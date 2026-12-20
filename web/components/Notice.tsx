import type { ReactNode, Ref } from "react";

type Tone = "error" | "success" | "warning" | "info";

const toneClass: Record<Tone, string> = {
  error: "border-danger bg-danger-soft text-danger",
  success: "border-ink bg-paper-2 text-ink",
  warning: "border-vermilion bg-vermilion-soft text-vermilion-deep",
  info: "border-field-line bg-paper text-ink",
};

interface NoticeProps {
  tone: Tone;
  children: ReactNode;
  id?: string;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

// Errors assert themselves to assistive tech; other tones are polite status messages.
export default function Notice({ tone, children, id, className = "", ref }: NoticeProps) {
  return (
    <div
      ref={ref}
      id={id}
      role={tone === "error" ? "alert" : "status"}
      tabIndex={ref ? -1 : undefined}
      className={`notice break-words rounded-r-sm border-l-2 px-4 py-3 text-sm leading-6 ${toneClass[tone]} ${className}`}
    >
      {children}
    </div>
  );
}
