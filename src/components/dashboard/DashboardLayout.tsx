import {
	ClipboardPaste,
	Contact,
	LayoutDashboard,
	Link2,
	Settings,
	type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../../lib/auth';
import { eyebrowClass, pageTitleClass } from '../../lib/ui';

interface DashboardNavItem {
	to: string;
	key: string;
	icon: LucideIcon;
	end?: boolean;
}

const NAV_ITEMS: readonly DashboardNavItem[] = [
	{ to: '/dashboard', key: 'overview', icon: LayoutDashboard, end: true },
	{ to: '/dashboard/links', key: 'links', icon: Link2 },
	{ to: '/dashboard/pastes', key: 'pastes', icon: ClipboardPaste },
	{ to: '/dashboard/pages', key: 'pages', icon: Contact },
	{ to: '/dashboard/settings', key: 'settings', icon: Settings },
];

export function DashboardLayout() {
	const { t } = useTranslation();
	const { user } = useAuth();

	return (
		<section className="tp-page-enter space-y-8 pb-20 sm:pb-24">
			<header className="flex flex-wrap items-end justify-between gap-4">
				<div className="max-w-[60rem]">
					<p className={eyebrowClass}>{t('dashboard.eyebrow')}</p>
					<h1 className={`mt-3 ${pageTitleClass}`}>{t('dashboard.title')}</h1>
					<p className="mt-2 max-w-[62ch] text-base leading-relaxed text-muted">
						{t('dashboard.body')}
					</p>
				</div>
				{user ? (
					<p className="inline-flex min-h-9 items-center rounded-pill border border-line bg-surface/70 px-3.5 font-mono text-xs font-medium text-ink backdrop-blur-md">
						@{user.username}
					</p>
				) : null}
			</header>

			<div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-8">
				<nav
					aria-label={t('dashboard.navigationLabel')}
					className="rounded-panel border border-line bg-surface/60 p-2 backdrop-blur-xl lg:sticky lg:top-24"
				>
					<ul
						className="flex gap-1.5 overflow-x-auto pb-0.5 lg:flex-col lg:overflow-visible"
						role="list"
					>
						{NAV_ITEMS.map((item) => {
							const Icon = item.icon;
							return (
								<li key={item.to} className="shrink-0 lg:w-full">
									<NavLink
										to={item.to}
										end={item.end}
										className={({ isActive }) =>
											`inline-flex min-h-11 w-full items-center gap-2.5 rounded-control px-3.5 py-2.5 text-sm font-medium whitespace-nowrap transition-[color,background-color,box-shadow] duration-[var(--motion-fast)] ease-out ${
												isActive
													? 'bg-brand text-on-brand shadow-[var(--shadow-control)]'
													: 'text-muted hover:bg-surface-2 hover:text-ink'
											}`
										}
									>
										<Icon className="size-4 shrink-0" aria-hidden="true" />
										{t(`dashboard.nav.${item.key}`)}
									</NavLink>
								</li>
							);
						})}
					</ul>
				</nav>

				<div className="min-w-0">
					<Outlet />
				</div>
			</div>
		</section>
	);
}
