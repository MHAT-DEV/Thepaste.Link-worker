import { ClipboardPaste, Contact, Link2, Users, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchPublicStats, normalizeApiError } from '../lib/api';
import { plainEyebrowClass, sectionTitleClass, staggerClass } from '../lib/ui';
import type { PlatformStatsData } from '../shared/stats';

interface StatCard {
	key:
		| 'short_urls_total'
		| 'bio_profiles_total'
		| 'paste_shares_total'
		| 'registered_members_total';
	icon: LucideIcon;
}

const CARDS: readonly StatCard[] = [
	{ key: 'short_urls_total', icon: Link2 },
	{ key: 'bio_profiles_total', icon: Contact },
	{ key: 'paste_shares_total', icon: ClipboardPaste },
	{ key: 'registered_members_total', icon: Users },
];

type StatsState =
	| { status: 'loading' }
	| { status: 'ready'; stats: PlatformStatsData }
	| { status: 'error' };

export function PlatformStats() {
	const { t, i18n } = useTranslation();
	const [state, setState] = useState<StatsState>({ status: 'loading' });

	useEffect(() => {
		const controller = new AbortController();
		fetchPublicStats(controller.signal)
			.then((stats) => {
				if (!controller.signal.aborted) setState({ status: 'ready', stats });
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				void normalizeApiError(error);
				setState({ status: 'error' });
			});
		return () => controller.abort();
	}, []);

	const formatNumber = (value: number): string =>
		new Intl.NumberFormat(i18n.resolvedLanguage ?? i18n.language).format(value);

	return (
		<section id="stats" aria-labelledby="platform-stats-title" className="scroll-mt-24">
			<div className="flex flex-wrap items-end justify-between gap-4">
				<div>
					<p className={plainEyebrowClass}>{t('home.stats.eyebrow')}</p>
					<h2 id="platform-stats-title" className={`mt-2 ${sectionTitleClass} sm:text-3xl`}>
						{t('home.stats.title')}
					</h2>
				</div>
				<p className="max-w-[46ch] text-sm leading-relaxed text-muted">{t('home.stats.body')}</p>
			</div>

			{state.status === 'error' ? (
				<p
					role="alert"
					className="mt-6 rounded-card border border-line border-l-2 border-l-danger bg-danger-soft/50 p-4 text-sm font-medium text-ink"
				>
					{t('home.stats.error')}
				</p>
			) : (
				<dl
					className={`${staggerClass} mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4`}
					aria-busy={state.status === 'loading'}
				>
					{CARDS.map((card) => {
						const Icon = card.icon;
						return (
							<div
								key={card.key}
								className="hover-lift flex flex-col gap-4 rounded-panel border border-line bg-surface/60 p-5 shadow-[var(--shadow-card)] backdrop-blur-sm"
							>
								<dt className="flex flex-col gap-4 text-sm font-medium text-muted">
									<span className="flex items-center justify-between gap-3">
										<span
											className="flex size-10 items-center justify-center rounded-control border border-brand/20 bg-brand-soft text-brand"
											aria-hidden="true"
										>
											<Icon className="size-5" strokeWidth={1.75} />
										</span>
										<span
											className="h-px w-10 bg-gradient-to-r from-brand to-accent"
											aria-hidden="true"
										/>
									</span>
									{t(`home.stats.cards.${card.key}`)}
								</dt>
								<dd className="text-4xl font-semibold tabular-nums tracking-[-0.04em] text-ink">
									{state.status === 'ready' ? (
										formatNumber(state.stats[card.key])
									) : (
										<>
											<span className="sr-only">{t('home.stats.loading')}</span>
											<span
												className="inline-block h-10 w-20 animate-pulse rounded-pill bg-sunken align-middle motion-reduce:animate-none"
												aria-hidden="true"
											/>
										</>
									)}
								</dd>
							</div>
						);
					})}
				</dl>
			)}
			<p className="mt-4 font-mono text-xs text-muted">{t('home.stats.privacy')}</p>
		</section>
	);
}
