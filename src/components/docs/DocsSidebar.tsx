import { ChevronDown, ChevronRight, Home } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
	DOCS_CATEGORIES,
	getDocsArticlesForCategory,
	type DocsLanguage,
} from '../../content/docs/manifest';

function activeLanguage(i18n: { resolvedLanguage?: string; language?: string }): DocsLanguage {
	const value = (i18n.resolvedLanguage ?? i18n.language ?? '').toLowerCase().split('-')[0];
	return value === 'th' ? 'th' : 'en';
}

export function DocsSidebar({
	activeSlug,
	onNavigate,
}: {
	activeSlug?: string;
	onNavigate?: () => void;
}) {
	const { t, i18n } = useTranslation();
	const language = activeLanguage(i18n);
	const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => {
		if (!activeSlug) return new Set(DOCS_CATEGORIES.map((category) => category.id));
		const activeCategory = DOCS_CATEGORIES.find((category) =>
			getDocsArticlesForCategory(category.id).some((article) => article.slug === activeSlug),
		);
		return new Set(activeCategory ? [activeCategory.id] : DOCS_CATEGORIES.map((category) => category.id));
	});

	const toggleCategory = (id: string) => {
		setExpanded((current) => {
			const next = new Set(current);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	};

	return (
		<nav aria-label={t('docs.sidebar.label')} className="docs-sidebar">
			<Link
				to="/docs"
				onClick={onNavigate}
				className="docs-sidebar-home"
				aria-current={activeSlug ? undefined : 'page'}
			>
				<Home className="size-4" aria-hidden="true" />
				{t('docs.sidebar.home')}
			</Link>
			<div className="space-y-3">
				{DOCS_CATEGORIES.map((category) => {
					const isOpen = expanded.has(category.id);
					const articles = getDocsArticlesForCategory(category.id);
					const listId = `docs-category-${category.id}`;
					return (
						<div key={category.id} className="docs-sidebar-category">
							<button
								type="button"
								onClick={() => toggleCategory(category.id)}
								aria-expanded={isOpen}
								aria-controls={listId}
								className="docs-sidebar-category-toggle"
							>
								{isOpen ? (
									<ChevronDown className="size-4 shrink-0" aria-hidden="true" />
								) : (
									<ChevronRight className="size-4 shrink-0" aria-hidden="true" />
								)}
								<span>{category.title[language] ?? category.title.en}</span>
							</button>
							{isOpen ? (
								<ul id={listId} className="docs-sidebar-list">
									{articles.map((article) => {
										const current = article.slug === activeSlug;
										return (
											<li key={article.id}>
												<Link
													to={article.path}
													onClick={onNavigate}
													aria-current={current ? 'page' : undefined}
													className={`docs-sidebar-link ${current ? 'is-active' : ''}`}
												>
													{article.title[language] ?? article.title.en}
												</Link>
											</li>
										);
									})}
								</ul>
							) : (
								<ul id={listId} hidden className="docs-sidebar-list" />
							)}
						</div>
					);
				})}
			</div>
		</nav>
	);
}
