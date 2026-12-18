import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { buttonClass } from '../lib/ui';

interface ModerationSection {
	key: string;
	to?: string;
	available: boolean;
}

const SECTIONS: readonly ModerationSection[] = [
	{ key: 'overview', available: true },
	{ key: 'reports', to: '/dashboard/reports', available: true },
	{ key: 'queue', available: false },
	{ key: 'threats', available: false },
	{ key: 'abuse', available: false },
	{ key: 'history', available: false },
];

export function DashboardModerationPage() {
	const { t } = useTranslation();
	return (
		<div className="space-y-6">
			<PageHeader
				eyebrow={t('dashboard.moderation.eyebrow')}
				title={t('dashboard.moderation.title')}
				body={t('dashboard.moderation.body')}
			/>
			<ul className="grid gap-4 sm:grid-cols-2" role="list">
				{SECTIONS.map((section) => (
					<li key={section.key}>
						<Panel variant="card" className="h-full">
							<div className="flex flex-wrap items-start justify-between gap-2">
								<h2 className="text-base font-semibold text-ink">
									{t(`dashboard.moderation.sections.${section.key}.title`)}
								</h2>
								<span className="rounded-pill border border-line px-2 py-0.5 font-mono text-[0.65rem] uppercase tracking-[0.08em] text-muted">
									{section.available
										? t('dashboard.availability.available')
										: t('dashboard.availability.unavailable')}
								</span>
							</div>
							<p className="mt-2 text-sm leading-relaxed text-muted">
								{t(`dashboard.moderation.sections.${section.key}.body`)}
							</p>
							{section.to ? (
								<Link to={section.to} className={`${buttonClass('secondary', 'sm')} mt-4`}>
									{t('dashboard.open')}
								</Link>
							) : null}
						</Panel>
					</li>
				))}
			</ul>
			<Panel variant="flat">
				<p className="text-sm leading-relaxed text-muted">
					{t('dashboard.moderation.serverNote')}
				</p>
			</Panel>
		</div>
	);
}
