import { ChevronDown, Menu, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import '../../styles/docs.css';
import type { DocsHeading } from '../../lib/docs/markdown';
import { DocsSearch } from './DocsSearch';
import { DocsSidebar } from './DocsSidebar';

interface DocsShellProps {
	activeSlug?: string;
	toc?: readonly DocsHeading[];
	children: ReactNode;
}

export function DocsShell({ activeSlug, toc = [], children }: DocsShellProps) {
	const { t } = useTranslation();
	const [mobileOpen, setMobileOpen] = useState(false);
	const hasToc = toc.length > 0;

	return (
		<div className="tp-page-enter mx-auto w-full pb-20 pt-2">
			<div className="mb-6 flex items-center justify-between gap-4 rounded-pill border border-line bg-surface/60 p-1.5 pl-4 backdrop-blur-xl lg:hidden">
				<Link to="/docs" className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold text-ink">
					<span className="tp-signal shrink-0" aria-hidden="true" />
					<span className="truncate">
						thePaste.link <span className="font-normal text-muted">/ docs</span>
					</span>
				</Link>
				<button
					type="button"
					onClick={() => setMobileOpen((open) => !open)}
					aria-expanded={mobileOpen}
					aria-controls="docs-mobile-navigation"
					className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-pill border border-line bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-2"
				>
					{mobileOpen ? (
						<X className="size-4" aria-hidden="true" />
					) : (
						<Menu className="size-4" aria-hidden="true" />
					)}
					{t('docs.navigation.menu')}
				</button>
			</div>

			<div className="grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10 xl:grid-cols-[15rem_minmax(0,1fr)_14rem]">
				<aside
					id="docs-mobile-navigation"
					className={`${mobileOpen ? 'block' : 'hidden'} min-w-0 lg:block`}
				>
					<div className="space-y-5 lg:sticky lg:top-24">
						<DocsSearch variant="compact" />
						<DocsSidebar activeSlug={activeSlug} onNavigate={() => setMobileOpen(false)} />
					</div>
				</aside>

				<div className="min-w-0">
					{hasToc ? (
						<details className="docs-mobile-toc mb-6 rounded-card border border-line bg-surface p-3 xl:hidden">
							<summary className="flex cursor-pointer items-center justify-between gap-2 text-sm font-semibold text-ink">
								{t('docs.toc.label')}
								<ChevronDown className="size-4" aria-hidden="true" />
							</summary>
							<ol className="mt-3 space-y-1.5 text-sm">
								{toc.map((heading) => (
									<li key={heading.id} className={heading.level === 3 ? 'pl-3' : undefined}>
										<a href={`#${heading.id}`} className="docs-toc-link">
											{heading.text}
										</a>
									</li>
								))}
							</ol>
						</details>
					) : null}
					{children}
				</div>

				{hasToc ? (
					<aside className="hidden min-w-0 xl:block" aria-label={t('docs.toc.asideLabel')}>
						<nav aria-label={t('docs.toc.label')} className="docs-toc lg:sticky lg:top-24">
							<p className="docs-toc-title">{t('docs.toc.label')}</p>
							<ol className="space-y-1.5 text-sm">
								{toc.map((heading) => (
									<li key={heading.id} className={heading.level === 3 ? 'pl-3' : undefined}>
										<a href={`#${heading.id}`} className="docs-toc-link">
											{heading.text}
										</a>
									</li>
								))}
							</ol>
						</nav>
					</aside>
				) : null}
			</div>
		</div>
	);
}
