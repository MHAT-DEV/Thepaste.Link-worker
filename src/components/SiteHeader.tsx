import { ChevronDown, Menu, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useLocation } from 'react-router';
import { useAuth } from '../lib/auth';
import { iconButtonClass, shellClass } from '../lib/ui';
import { UserMenu } from './auth/UserMenu';
import { BrandMark } from './BrandMark';
import { LanguageSelector } from './LanguageSelector';
import { ThemeSelector } from './ThemeSelector';

/** One anchor style that becomes a pill on desktop and a row in the mobile sheet. */
const navLinkClass = ({ isActive }: { isActive: boolean }) =>
	`flex min-h-11 items-center rounded-control px-3 py-2.5 text-sm font-medium transition-[color,background-color] duration-[var(--motion-fast)] ease-out lg:min-h-9 lg:rounded-pill lg:px-3 lg:py-1.5 ${
		isActive
			? 'bg-brand-soft text-brand'
			: 'text-ink hover:bg-surface-2 lg:text-muted lg:hover:text-ink'
	}`;

function ManagementMenu({ onNavigate }: { onNavigate?: () => void }) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const location = useLocation();
	const menuId = useId();
	const containerRef = useRef<HTMLLIElement | null>(null);

	useEffect(() => {
		setOpen(false);
	}, [location.pathname]);

	useEffect(() => {
		if (!open) return;
		const scope = globalThis as unknown as {
			addEventListener?: (type: string, listener: (event: { key?: string; target?: unknown }) => void) => void;
			removeEventListener?: (type: string, listener: (event: { key?: string; target?: unknown }) => void) => void;
		};
		const handleKeyDown = (event: { key?: string }) => {
			if (event.key === 'Escape') setOpen(false);
		};
		const handlePointerDown = (event: { target?: unknown }) => {
			const container = containerRef.current as unknown as {
				contains?: (node: unknown) => boolean;
			} | null;
			if (event.target !== undefined && container?.contains?.(event.target)) return;
			setOpen(false);
		};
		scope.addEventListener?.('keydown', handleKeyDown);
		scope.addEventListener?.('mousedown', handlePointerDown);
		return () => {
			scope.removeEventListener?.('keydown', handleKeyDown);
			scope.removeEventListener?.('mousedown', handlePointerDown);
		};
	}, [open]);

	const itemClass =
		'block rounded-control px-3 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-2 hover:text-brand';

	return (
		<li ref={containerRef} className="relative">
			<button
				type="button"
				aria-haspopup="true"
				aria-expanded={open}
				aria-controls={menuId}
				onClick={() => setOpen((value) => !value)}
				className="flex min-h-11 w-full items-center justify-between gap-1 rounded-control px-3 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-surface-2 lg:min-h-9 lg:w-auto lg:rounded-pill lg:px-3 lg:py-1.5 lg:text-muted lg:hover:text-ink"
			>
				{t('navigation.management')}
				<ChevronDown
					className={`size-4 transition-transform duration-[var(--motion-fast)] ease-out ${open ? 'rotate-180' : ''}`}
					aria-hidden="true"
				/>
			</button>
			<ul
				id={menuId}
				hidden={!open}
				className="tp-menu-enter relative z-30 mt-1 w-full rounded-card border border-line bg-surface/90 p-1.5 shadow-[var(--shadow-popover)] backdrop-blur-xl lg:absolute lg:left-0 lg:top-full lg:mt-2 lg:min-w-[16rem]"
				role="list"
			>
				<li>
					<Link to="/links" onClick={onNavigate} className={itemClass}>
						{t('navigation.shortLinkManagement')}
					</Link>
				</li>
				<li>
					<Link to="/pastes" onClick={onNavigate} className={itemClass}>
						{t('navigation.pasteManagement')}
					</Link>
				</li>
				<li>
					<Link to="/bio/manage" onClick={onNavigate} className={itemClass}>
						{t('navigation.bioManagement')}
					</Link>
				</li>
			</ul>
		</li>
	);
}

export function SiteHeader() {
	const { t } = useTranslation();
	const { status } = useAuth();
	const location = useLocation();
	const [menuOpen, setMenuOpen] = useState(false);
	const toggleRef = useRef<HTMLButtonElement | null>(null);

	useEffect(() => {
		setMenuOpen(false);
	}, [location.pathname]);

	useEffect(() => {
		if (!menuOpen) return;
		const scope = globalThis as unknown as {
			addEventListener?: (type: string, listener: (event: { key: string }) => void) => void;
			removeEventListener?: (type: string, listener: (event: { key: string }) => void) => void;
		};
		const handleKeyDown = (event: { key: string }) => {
			if (event.key !== 'Escape') return;
			setMenuOpen(false);
			(toggleRef.current as unknown as { focus?: () => void } | null)?.focus?.();
		};
		scope.addEventListener?.('keydown', handleKeyDown);
		return () => scope.removeEventListener?.('keydown', handleKeyDown);
	}, [menuOpen]);

	const closeMenu = () => setMenuOpen(false);

	return (
		<header className="glass-nav sticky top-0 z-[var(--z-sticky)]">
			<div className={`${shellClass} flex flex-wrap items-center gap-x-4 gap-y-3 py-3`}>
				<BrandMark />
				<button
					ref={toggleRef}
					type="button"
					onClick={() => setMenuOpen((value) => !value)}
					aria-expanded={menuOpen}
					aria-controls="site-navigation"
					aria-label={t(menuOpen ? 'navigation.closeMenu' : 'navigation.openMenu')}
					className={`${iconButtonClass} ml-auto lg:hidden`}
				>
					{menuOpen ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
				</button>

				<div
					id="site-navigation"
					className={`order-3 basis-full lg:contents ${menuOpen ? 'block' : 'hidden'}`}
				>
					<nav
						aria-label={t('navigation.label')}
						className="tp-menu-enter rounded-panel border border-line bg-surface/60 p-2 backdrop-blur-xl lg:order-2 lg:ml-6 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none"
					>
						<ul className="flex flex-col gap-0.5 text-sm font-medium text-ink lg:flex-row lg:flex-wrap lg:items-center lg:gap-1">
							<li>
								<a
									href="/#tools"
									onClick={closeMenu}
									className="flex min-h-11 items-center rounded-control px-3 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-surface-2 lg:min-h-9 lg:rounded-pill lg:px-3 lg:py-1.5 lg:text-muted lg:hover:text-ink"
								>
									{t('navigation.tools')}
								</a>
							</li>
							{status === 'authenticated' ? (
								<li>
									<NavLink to="/dashboard" className={navLinkClass} onClick={closeMenu}>
										{t('navigation.dashboard')}
									</NavLink>
								</li>
							) : status === 'guest' || status === 'error' ? (
								<ManagementMenu onNavigate={closeMenu} />
							) : null}
							<li>
								<NavLink to="/docs" className={navLinkClass} onClick={closeMenu}>
									{t('navigation.docs')}
								</NavLink>
							</li>
							<li>
								<NavLink to="/feedback" className={navLinkClass} onClick={closeMenu}>
									{t('navigation.feedback')}
								</NavLink>
							</li>
							<li>
								<NavLink to="/appeal" className={navLinkClass} onClick={closeMenu}>
									{t('navigation.appeals')}
								</NavLink>
							</li>
						</ul>
					</nav>
					{/*
						At lg the controls always need their own row: brand + nav + auth controls
						never fit on one line inside the 76rem shell. Reserving that row from the
						first paint keeps the header height independent of the async auth state,
						so resolving the session cannot shift the page (CLS).
					*/}
					<div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 lg:order-3 lg:mt-0 lg:basis-full lg:justify-end lg:border-0 lg:pt-0">
						<UserMenu />
						<LanguageSelector />
						<ThemeSelector compact />
					</div>
				</div>
			</div>
		</header>
	);
}
