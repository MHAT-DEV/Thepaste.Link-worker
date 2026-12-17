/**
 * Canonical class strings for the thePaste.link design system.
 *
 * Every value here maps to a token in `src/styles/index.css`. Pages and
 * components import these instead of writing their own border, shadow,
 * spacing or colour combinations. See docs/COMPONENT_GUIDELINES.md.
 */

/* ---------------------------------------------------------------- */
/* Layout and surfaces                                              */
/* ---------------------------------------------------------------- */

/** Flat surface: one hairline, padded, no elevation. */
export const panelClass = 'relative rounded-panel border border-line bg-surface p-5 sm:p-7';

/** Raised surface with the standard ambient elevation. */
export const sheetClass =
	'tp-sheen relative overflow-hidden rounded-panel border border-line bg-surface p-5 shadow-[var(--shadow-card)] sm:p-7';

/** Raised primary sheet with room for a hero treatment. */
export const tapedSheetClass =
	'tp-sheen glass relative overflow-hidden rounded-panel p-6 pt-10 shadow-[var(--shadow-sheet)] sm:p-8 sm:pt-11';

/** Inset block for grouped form content or metadata. */
export const insetClass = 'rounded-card border border-line bg-sunken/60 p-4 sm:p-5';

/** Page container used inside the app shell. */
export const pageStackClass = 'tp-page-enter space-y-8 pb-20 sm:space-y-10 sm:pb-24';

/** Short related group whose members enter in sequence. */
export const staggerClass = 'tp-stagger';

/** Horizontal shell: one max width and one padding rhythm for header, main and footer. */
export const shellClass = 'mx-auto w-full max-w-[var(--content-max)] px-5 sm:px-8 lg:px-10';

/* ---------------------------------------------------------------- */
/* Typography                                                       */
/* ---------------------------------------------------------------- */

export const eyebrowClass =
	'inline-flex items-center gap-2.5 font-mono text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-brand before:h-px before:w-6 before:bg-gradient-to-r before:from-brand before:to-accent';

export const plainEyebrowClass =
	'font-mono text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-brand';

export const pageTitleClass =
	'text-balance text-3xl font-semibold leading-[1.08] tracking-[-0.035em] text-ink sm:text-4xl';

export const displayTitleClass =
	'text-balance text-4xl font-semibold leading-[1.02] tracking-[-0.045em] text-ink sm:text-5xl lg:text-6xl';

export const sectionTitleClass =
	'text-2xl font-semibold leading-tight tracking-[-0.025em] text-ink';

export const cardTitleClass = 'text-lg font-semibold tracking-[-0.015em] text-ink';

export const bodyTextClass = 'text-base leading-relaxed text-muted';

export const hintClass = 'text-xs leading-relaxed text-muted';

export const monoMetaClass =
	'font-mono text-[0.7rem] font-medium uppercase tracking-[0.12em] text-muted';

/* ---------------------------------------------------------------- */
/* Controls                                                         */
/* ---------------------------------------------------------------- */

const controlBase =
	'w-full rounded-control border border-line bg-surface px-3.5 py-2.5 text-base text-ink shadow-[var(--shadow-inset)] transition-[border-color,box-shadow,background-color] duration-[var(--motion-fast)] ease-out placeholder:text-subtle hover:border-line-strong focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25 disabled:cursor-not-allowed disabled:border-line disabled:bg-sunken disabled:text-muted disabled:opacity-60 aria-[invalid=true]:border-danger aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-danger/20';

export const fieldClass = `min-h-11 ${controlBase}`;

export const textareaClass = `${controlBase} min-h-28 resize-y leading-relaxed`;

export const selectClass = `min-h-11 ${controlBase} cursor-pointer`;

export const labelClass = 'block text-sm font-medium text-ink';

export const fieldErrorClass = 'text-sm font-medium text-danger';

export const fieldHintClass = hintClass;

export const checkboxClass = 'size-4 rounded-sm border border-line-strong accent-brand';

/* ---------------------------------------------------------------- */
/* Buttons                                                          */
/* ---------------------------------------------------------------- */

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-solid';
export type ButtonSize = 'sm' | 'md' | 'lg';

const buttonBase =
	'inline-flex items-center justify-center gap-2 rounded-pill border font-semibold whitespace-nowrap transition-[transform,background-color,color,box-shadow,border-color] duration-[var(--motion-fast)] ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:pointer-events-none disabled:opacity-50 motion-safe:active:scale-[0.98]';

const buttonSizes: Record<ButtonSize, string> = {
	sm: 'min-h-9 px-3.5 py-1.5 text-xs',
	md: 'min-h-11 px-5 py-2 text-sm',
	lg: 'min-h-12 px-6 py-2.5 text-base',
};

const buttonVariants: Record<ButtonVariant, string> = {
	primary:
		'border-transparent bg-brand text-on-brand shadow-[var(--shadow-control)] hover:bg-brand-strong hover:shadow-[var(--shadow-glow)]',
	secondary:
		'border-line bg-surface/70 text-ink shadow-[var(--shadow-inset)] backdrop-blur-md hover:border-line-strong hover:bg-surface-2',
	ghost: 'border-transparent bg-transparent text-muted hover:bg-surface-2 hover:text-ink',
	danger: 'border-danger/30 bg-danger-soft text-danger hover:border-danger/50',
	'danger-solid':
		'border-transparent bg-danger text-on-danger shadow-[var(--shadow-control)] hover:bg-danger-strong',
};

export function buttonClass(
	variant: ButtonVariant = 'primary',
	size: ButtonSize = 'md',
	extra?: string,
): string {
	return [buttonBase, buttonSizes[size], buttonVariants[variant], extra]
		.filter(Boolean)
		.join(' ');
}

/** Default primary action, kept for the existing import sites. */
export const primaryButtonClass = buttonClass('primary', 'md');

export const secondaryButtonClass = buttonClass('secondary', 'md');

export const ghostButtonClass = buttonClass('ghost', 'md');

export const dangerButtonClass = buttonClass('danger', 'md');

export const iconButtonClass =
	'inline-flex size-10 shrink-0 items-center justify-center rounded-pill border border-line bg-surface/70 text-ink backdrop-blur-md transition-[background-color,color,border-color,transform] duration-[var(--motion-fast)] ease-out hover:border-line-strong hover:bg-surface-2 motion-safe:active:scale-95 disabled:cursor-not-allowed disabled:opacity-40';

/* ---------------------------------------------------------------- */
/* Badges and status                                                */
/* ---------------------------------------------------------------- */

export type BadgeTone =
	| 'neutral'
	| 'brand'
	| 'accent'
	| 'success'
	| 'warning'
	| 'danger'
	| 'info'
	| 'outline';

const badgeBase =
	'inline-flex items-center gap-1.5 rounded-pill border px-2.5 py-0.5 font-mono text-[0.65rem] font-medium tracking-[0.04em]';

const badgeTones: Record<BadgeTone, string> = {
	neutral: 'border-line bg-surface-2 text-muted',
	brand: 'border-brand/30 bg-brand-soft text-brand',
	accent: 'border-accent/40 bg-accent/15 text-ink',
	success: 'border-success/30 bg-success-soft text-success',
	warning: 'border-warning/30 bg-warning-soft text-warning',
	danger: 'border-danger/30 bg-danger-soft text-danger',
	info: 'border-info/30 bg-info-soft text-info',
	outline: 'border-line bg-transparent text-muted',
};

export function badgeClass(tone: BadgeTone = 'neutral', extra?: string): string {
	return [badgeBase, badgeTones[tone], extra].filter(Boolean).join(' ');
}

/* ---------------------------------------------------------------- */
/* Alerts                                                           */
/* ---------------------------------------------------------------- */

export type AlertTone = 'error' | 'success' | 'warning' | 'info' | 'note';

const alertBase =
	'rounded-card border border-line bg-surface px-4 py-3 text-sm leading-relaxed text-ink shadow-[var(--shadow-control)]';

const alertTones: Record<AlertTone, string> = {
	error: 'border-l-2 border-l-danger bg-danger-soft/50',
	success: 'border-l-2 border-l-success bg-success-soft/50',
	warning: 'border-l-2 border-l-warning bg-warning-soft/50',
	info: 'border-l-2 border-l-info bg-info-soft/50',
	note: 'border-l-2 border-l-brand bg-brand-soft/40',
};

export function alertClass(tone: AlertTone): string {
	return `${alertBase} ${alertTones[tone]}`;
}

/* ---------------------------------------------------------------- */
/* Links                                                            */
/* ---------------------------------------------------------------- */

export const textLinkClass =
	'font-medium text-brand underline-offset-4 transition-colors hover:text-brand-strong hover:underline';

export const quietTextLinkClass =
	'font-medium text-ink underline-offset-4 transition-colors hover:text-brand hover:underline';
