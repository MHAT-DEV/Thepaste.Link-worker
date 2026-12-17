import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export interface EmptyStateProps {
	title: string;
	body?: ReactNode;
	icon?: LucideIcon;
	action?: ReactNode;
	className?: string;
}

/** Empty, not-found and no-results panels share this shape and voice. */
export function EmptyState({ title, body, icon: Icon, action, className }: EmptyStateProps) {
	return (
		<div
			className={[
				'relative rounded-panel border border-dashed border-line-strong bg-surface/60 p-6 text-center backdrop-blur-sm sm:p-8',
				className,
			]
				.filter(Boolean)
				.join(' ')}
		>
			{Icon ? (
				<span
					className="mx-auto flex size-12 items-center justify-center rounded-2xl border border-brand/25 bg-brand-soft text-brand shadow-[var(--shadow-glow)]"
					aria-hidden="true"
				>
					<Icon className="size-5" strokeWidth={1.75} />
				</span>
			) : null}
			<h2 className="mt-4 text-lg font-semibold tracking-[-0.015em] text-ink">{title}</h2>
			{body ? (
				<p className="mx-auto mt-2 max-w-[52ch] text-sm leading-relaxed text-muted">{body}</p>
			) : null}
			{action ? <div className="mt-5 flex flex-wrap justify-center gap-2.5">{action}</div> : null}
		</div>
	);
}
