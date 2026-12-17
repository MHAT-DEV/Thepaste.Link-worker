import { ClipboardList, Globe2, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { eyebrowClass } from '../../lib/ui';

export function AppealHomePage() {
	const { t } = useTranslation();
	const choices = [
		{ to: '/appeal/user', key: 'user', icon: ClipboardList },
		{ to: '/appeal/domain-owner', key: 'domainOwner', icon: Globe2 },
		{ to: '/appeal/status', key: 'status', icon: Search },
	] as const;

	return (
		<section className="tp-page-enter space-y-10 pb-20 pt-2 sm:pb-24">
			<header className="max-w-[62rem]">
				<p className={eyebrowClass}>{t('appeals.eyebrow')}</p>
				<h1 className="mt-3 text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.045em] text-ink sm:text-5xl">
					{t('appeals.home.title')}
				</h1>
				<p className="mt-5 max-w-[64ch] text-lg leading-relaxed text-muted">
					{t('appeals.home.body')}
				</p>
			</header>
			<ul className="grid gap-4 md:grid-cols-3" role="list">
				{choices.map(({ to, key, icon: Icon }) => (
					<li key={to}>
						<Link
							to={to}
							className="hover-lift group flex h-full flex-col gap-4 rounded-panel border border-line bg-surface/60 p-5 shadow-[var(--shadow-card)] backdrop-blur-sm"
						>
							<span
								className="flex size-11 items-center justify-center rounded-control border border-brand/20 bg-brand-soft text-brand"
								aria-hidden="true"
							>
								<Icon className="size-5" strokeWidth={1.75} />
							</span>
							<h2 className="text-xl font-semibold tracking-[-0.02em] text-ink">
								{t(`appeals.home.choices.${key}.title`)}
							</h2>
							<p className="text-sm leading-relaxed text-muted">
								{t(`appeals.home.choices.${key}.body`)}
							</p>
							<span className="mt-auto font-mono text-xs font-semibold uppercase tracking-[0.12em] text-brand">
								{t(`appeals.home.choices.${key}.action`)}
							</span>
						</Link>
					</li>
				))}
			</ul>
			<p className="max-w-[62ch] border-l-2 border-accent pl-3 text-sm leading-relaxed text-muted">
				{t('appeals.home.securityNote')}
			</p>
		</section>
	);
}
