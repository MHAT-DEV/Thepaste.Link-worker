import { RotateCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { translateApiError } from '../i18n/apiErrors';
import { formatDateTime } from '../i18n/format';
import { normalizeApiError, fetchHealth, type HealthResult } from '../lib/api';
import type { ApiErrorParams } from '../shared/api';

type HealthState =
	| { status: 'loading' }
	| { status: 'ready'; health: HealthResult['health']; requestId: string }
	| { status: 'error'; code: string; params?: ApiErrorParams };

export function HealthPanel() {
	const { t, i18n } = useTranslation();
	const [attempt, setAttempt] = useState(0);
	const [state, setState] = useState<HealthState>({ status: 'loading' });
	const locale = i18n.resolvedLanguage ?? i18n.language;

	useEffect(() => {
		const controller = new AbortController();
		setState({ status: 'loading' });

		fetchHealth(controller.signal)
			.then((result) => {
				if (controller.signal.aborted) return;
				setState({ status: 'ready', health: result.health, requestId: result.requestId });
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				const apiError = normalizeApiError(error);
				setState({ status: 'error', code: apiError.code, params: apiError.params });
			});

		return () => controller.abort();
	}, [attempt]);

	const isLoading = state.status === 'loading';
	const statusLabel =
		state.status === 'ready'
			? t('home.status.operational')
			: state.status === 'error'
				? t('home.status.unavailable')
				: t('home.status.loading');
	const statusTone =
		state.status === 'ready'
			? 'bg-mint text-ink'
			: state.status === 'error'
				? 'bg-brand text-on-brand'
				: 'bg-brand-soft text-brand';

	return (
		<section id="status" aria-labelledby="status-title" className="scroll-mt-24">
			<div className="grid gap-6 lg:grid-cols-12 lg:items-end lg:gap-8">
				<div className="lg:col-span-5">
					<h2
						id="status-title"
						className="text-3xl font-bold leading-[1.05] tracking-[-0.035em] text-ink sm:text-4xl"
					>
						{t('home.status.title')}
					</h2>
					<p className="mt-3 max-w-[46ch] text-base leading-relaxed text-muted">{t('home.status.intro')}</p>
				</div>

				<div className="lg:col-span-7">
					<div className="rounded-card border border-line bg-surface" aria-busy={isLoading}>
						<div className="flex flex-wrap items-center justify-between gap-3 bg-ink px-5 py-3.5 text-paper">
							<h3 className="text-base font-semibold tracking-[-0.01em]">{t('home.status.cardTitle')}</h3>
							<p
								role="status"
								aria-live="polite"
								className={`w-fit px-2.5 py-1 text-xs font-semibold ${statusTone}`}
							>
								{statusLabel}
							</p>
						</div>

						<div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
							<div aria-live="polite">
								{state.status === 'ready' && (
									<dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
										<div className="min-w-0">
											<dt className="text-xs font-medium text-muted">{t('home.status.serviceLabel')}</dt>
											<dd className="mt-1 truncate font-mono text-sm font-medium text-ink">
												{state.health.service}
											</dd>
										</div>
										<div className="min-w-0">
											<dt className="text-xs font-medium text-muted">{t('home.status.versionLabel')}</dt>
											<dd className="mt-1 truncate font-mono text-sm font-medium text-ink">
												{state.health.version}
											</dd>
										</div>
										<div className="min-w-0">
											<dt className="text-xs font-medium text-muted">{t('home.status.checkedAtLabel')}</dt>
											<dd className="mt-1 font-mono text-sm font-medium tabular-nums text-ink">
												{formatDateTime(state.health.time, locale)}
											</dd>
										</div>
										<div className="min-w-0">
											<dt className="text-xs font-medium text-muted">{t('home.status.requestLabel')}</dt>
											<dd className="mt-1 break-all font-mono text-xs font-medium text-muted">
												{state.requestId}
											</dd>
										</div>
									</dl>
								)}

								{state.status === 'loading' && (
									<div className="grid gap-4 sm:grid-cols-2" aria-hidden="true">
										{[0, 1, 2, 3].map((item) => (
											<div key={item}>
												<div className="h-3 w-20 bg-line/60 motion-safe:animate-pulse" />
												<div className="mt-2 h-4 w-32 bg-line/40 motion-safe:animate-pulse" />
											</div>
										))}
									</div>
								)}

								{state.status === 'error' && (
									<p role="alert" className="max-w-[48ch] text-base leading-relaxed text-ink">
										{translateApiError(t, state.code, state.params)}
									</p>
								)}
							</div>

							<button
								type="button"
								onClick={() => setAttempt((value) => value + 1)}
								disabled={isLoading}
								className="inline-flex min-h-10 w-fit items-center justify-center gap-2 rounded-control border border-line bg-paper px-3.5 py-1.5 text-sm font-semibold text-ink transition-colors hover:bg-surface-2 disabled:cursor-wait disabled:opacity-60"
							>
								<RotateCw
									className={`size-4 ${isLoading ? 'motion-safe:animate-spin' : ''}`}
									strokeWidth={2}
									aria-hidden="true"
								/>
								{t('home.status.retry')}
							</button>
						</div>
					</div>
				</div>
			</div>
		</section>
	);
}
