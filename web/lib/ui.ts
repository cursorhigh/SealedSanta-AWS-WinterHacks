// Shared Tailwind class strings keep the Genesis editorial surfaces, focus states and 44px
// targets consistent across screens.

export const cardClass = "h-full rounded-sm border border-line bg-card p-6 sm:p-8";

export const panelClass = "h-full rounded-sm border border-ink bg-paper-2 p-6 sm:p-8";

export const sectionTitleClass = "display-md";

export const subTitleClass = "display-sm";

export const eyebrowClass = "eyebrow text-muted-strong";

export const eyebrowAccentClass = "eyebrow text-vermilion-deep";

export const labelClass = "block text-sm font-semibold leading-5 text-ink";

export const hintClass = "mt-1.5 break-words text-sm leading-[1.55] text-muted";

export const fieldErrorClass = "mt-1.5 text-sm font-medium text-danger";

export const inputBaseClass =
  "block min-h-11 w-full rounded-sm border border-field-line bg-paper px-3.5 text-base text-ink transition-[border-color,background-color,color,box-shadow] duration-150 ease-out placeholder:text-muted focus:border-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink disabled:cursor-not-allowed disabled:bg-paper-2 disabled:text-muted";

export const inputClass = `mt-1.5 ${inputBaseClass}`;

export const textareaClass = `mt-1.5 ${inputBaseClass} min-h-32 resize-y leading-7`;

export const monoInputBaseClass = `${inputBaseClass} font-mono text-sm`;

export const monoInputClass = `mt-1.5 ${monoInputBaseClass}`;

const buttonBase =
  "btn inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

export const primaryButtonClass = `${buttonBase} btn-primary bg-ink text-paper hover:bg-ink-3 focus-visible:outline-ink`;

export const secondaryButtonClass = `${buttonBase} btn-secondary border border-line-strong bg-transparent text-ink hover:bg-ink/5 focus-visible:outline-ink`;

export const ghostOnDarkButtonClass = `${buttonBase} btn-ghost border border-paper/40 bg-transparent text-paper hover:bg-paper/10 focus-visible:outline-paper`;

export const dangerButtonClass = `${buttonBase} btn-danger border border-danger/40 bg-transparent text-danger hover:bg-danger-soft focus-visible:outline-danger`;


export const textLinkClass =
  "rounded-sm font-semibold text-ink underline decoration-vermilion decoration-2 underline-offset-4 transition-[color,text-decoration-color] duration-150 ease-out hover:text-vermilion-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

export const quietLinkClass =
  "rounded-sm font-medium text-ink underline decoration-line-strong underline-offset-4 transition-[color,text-decoration-color] duration-150 ease-out hover:decoration-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

export const linkClass = textLinkClass;

export const badgeClass =
  "inline-flex items-center rounded-full border border-ink/20 bg-paper-2 px-2.5 py-0.5 font-mono text-[11px] font-medium uppercase leading-5 tracking-[0.08em] text-ink";

export const pendingBadgeClass =
  "inline-flex items-center rounded-full border border-line-strong bg-transparent px-2.5 py-0.5 font-mono text-[11px] font-medium uppercase leading-5 tracking-[0.08em] text-muted";

export const accentBadgeClass =
  "inline-flex items-center rounded-full border border-vermilion/30 bg-vermilion-soft px-2.5 py-0.5 font-mono text-[11px] font-medium uppercase leading-5 tracking-[0.08em] text-vermilion-deep";

export const tagHostClass = "font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-vermilion-deep";

export const tagYouClass = "font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-muted-strong";

