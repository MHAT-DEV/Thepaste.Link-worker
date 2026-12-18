import { ChevronDown, Menu, X } from 'lucide-react';
import { Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { MembershipBadge } from '../auth/MembershipBadge';
import { RouteFallback } from '../ui/RouteFallback';
import { useAuth } from '../../lib/auth';
import { eyebrowClass, pageTitleClass } from '../../lib/ui';
import { hasPermission } from '../../shared/permissions';
import { DASHBOARD_NAV_GROUPS } from './navigation';

export function DashboardLayout() {
	const { t } = useTranslation();
	const { user } = useAuth();
	const location = useLocation();
	const [menuOpen, setMenuOpen] = useState(false);

	useEffect(() => {
		setMenuOpen(false);
	}, [location.pathname]);

	const visibleGroups = DASHBOARD_NAV_GROUPS.map((group) => ({
		...group,
		items: group.items.filter(
			(item) => user !== null && hasPermission(user.membership, item.permission),
		),
	})).filter(
		(group) =>
			group.items.length > 0 &&
			(group.permission === undefined ||
				(user !== null && hasPermission(user.membership, group.permission))),
	);
	const activeEntry = visibleGroups
		.flatMap((group) => group.items.map((item) => ({ ...item, groupKey: group.key })))
		.filter((item) =>
			item.end
				? location.pathname === item.to
				: location.pathname === item.to || location.pathname.startsWith(`${item.to}/`),
		)
		.sort((left, right) => right.to.length - left.to.length)[0];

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
					<div className="flex flex-wrap items-center gap-2">
						<MembershipBadge membership={user.membership} />
						<p className="inline-flex min-h-9 items-center rounded-pill border border-line bg-surface/70 px-3.5 font-mono text-xs font-medium text-ink backdrop-blur-md">
							@{user.username}
						</p>
					</div>
				) : null}
			</header>

			<div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-8">
				<div className="lg:sticky lg:top-24">
					<button
						type="button"
						onClick={() => setMenuOpen((value) => !value)}
						aria-expanded={menuOpen}
						aria-controls="dashboard-navigation"
						className="flex min-h-11 w-full items-center justify-between rounded-panel border border-line bg-surface/70 px-4 py-2.5 text-sm font-semibold text-ink backdrop-blur-xl lg:hidden"
					>
						<span className="flex items-center gap-2">
							<Menu className="size-4" aria-hidden="true" />
							{t('dashboard.menu')}
						</span>
						{menuOpen ? (
							<X className="size-4" aria-hidden="true" />
						) : (
							<ChevronDown className="size-4" aria-hidden="true" />
						)}
					</button>
					<nav
						id="dashboard-navigation"
						aria-label={t('dashboard.navigationLabel')}
						className={`${menuOpen ? 'block' : 'hidden'} mt-2 rounded-panel border border-line bg-surface/60 p-2 backdrop-blur-xl lg:mt-0 lg:block`}
					>
						<div className="space-y-4">
							{visibleGroups.map((group) => (
								<div key={group.key}>
									<p className="px-3 pb-1 font-mono text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-muted">
										{t(`dashboard.nav.groups.${group.key}`)}
									</p>
									<ul className="flex flex-col gap-1" role="list">
										{group.items.map((item) => {
											const Icon = item.icon;
											return (
												<li key={item.to}>
													<NavLink
														to={item.to}
														end={item.end}
														className={({ isActive }) =>
															`inline-flex min-h-11 w-full items-center gap-2.5 rounded-control px-3.5 py-2.5 text-sm font-medium transition-[color,background-color,box-shadow] duration-[var(--motion-fast)] ease-out ${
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
								</div>
							))}
						</div>
					</nav>
				</div>

				<div className="min-w-0">
					{activeEntry ? (
						<nav aria-label={t('dashboard.breadcrumbLabel')} className="mb-4">
							<ol className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
								<li>
									<Link to="/dashboard" className="font-medium text-ink hover:text-brand">
										{t('dashboard.title')}
									</Link>
								</li>
								<li aria-hidden="true">/</li>
								<li>{t(`dashboard.nav.groups.${activeEntry.groupKey}`)}</li>
								<li aria-hidden="true">/</li>
								<li aria-current="page" className="font-semibold text-ink">
									{t(`dashboard.nav.${activeEntry.key}`)}
								</li>
							</ol>
						</nav>
					) : null}
					<Suspense fallback={<RouteFallback />}>
						<Outlet />
					</Suspense>
				</div>
			</div>
		</section>
	);
}
