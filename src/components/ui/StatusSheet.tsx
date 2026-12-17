import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { plainEyebrowClass } from '../../lib/ui';
import { Spinner } from './Spinner';

export interface StatusSheetProps {
	eyebrow: string;
	title: string;
	body?: ReactNode;
	/** Short mono code shown instead of the eyebrow (404, EXPIRED, ...). */
	code?: string;
	icon?: LucideIcon;
	tone?: 'neutral' | 'error';
	action?: ReactNode;
	loading?: boolean;
}

/**
 * The single loading/not-found/expired/error sheet used by public and
 * protected routes. Keeps status pages on the same surface system.
 */
export function StatusSheet({
	eyebrow,
	title,
	body,
	code,
	icon: Icon,
	tone = 'neutral',
	action,
	loading = false,
}: StatusSheetProps) {
	return (
		<section className="mx-auto w-full max-w-[38rem] pb-20 pt-4 sm:pb-24">
			<div
				role={tone === 'error' ? 'alert' : undefined}
				className="tp-sheen glass relative overflow-hidden rounded-panel p-6 shadow-[var(--shadow-sheet)] sm:p-8"
			>
				<div className="flex items-center gap-3">
					{Icon ? (
						<span
							className={`flex size-11 shrink-0 items-center justify-center rounded-2xl border ${
								tone === 'error'
									? 'border-danger/30 bg-danger-soft text-danger'
									: 'border-brand/25 bg-brand-soft text-brand'
							}`}
							aria-hidden="true"
						>
							<Icon className="size-5" strokeWidth={1.75} />
						</span>
					) : null}
					<p className={`${plainEyebrowClass} flex items-center gap-2`}>{code ?? eyebrow}</p>
				</div>
				<h1 className="mt-5 text-balance text-3xl font-semibold leading-[1.1] tracking-[-0.035em] text-ink sm:text-4xl">
					{title}
				</h1>
				{body ? <p className="mt-4 text-base leading-relaxed text-muted">{body}</p> : null}
				{loading ? (
					<div className="mt-5">
						<Spinner />
					</div>
				) : null}
				{action ? <div className="mt-6 flex flex-wrap gap-2.5">{action}</div> : null}
			</div>
		</section>
	);
}
