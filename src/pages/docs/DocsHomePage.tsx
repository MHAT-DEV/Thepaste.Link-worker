import { ArrowRight, BookOpen, LifeBuoy, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { DOCS_CATEGORIES, getDocsArticlesForCategory, type DocsLanguage } from '../../content/docs/manifest';
import { DocsSearch } from '../../components/docs/DocsSearch';
import { DocsShell } from '../../components/docs/DocsShell';

export function resolveDocsUiLanguage(i18n: { resolvedLanguage?: string; language?: string }): DocsLanguage {
	const value = (i18n.resolvedLanguage ?? i18n.language ?? '').toLowerCase().split('-')[0];
	return value === 'th' ? 'th' : 'en';
}

export function DocsHomePage() {
	const { t, i18n } = useTranslation();
	const language = resolveDocsUiLanguage(i18n);
	const popularGuides = getDocsArticlesForCategory('guides');
	const quickLinks = [
		{
			slug: 'getting-started',
			icon: BookOpen,
		},
		{
			slug: 'security',
			icon: ShieldCheck,
		},
		{
			slug: 'faq',
			icon: LifeBuoy,
		},
	];

	return (
		<DocsShell>
			<div className="docs-home">
				<header className="docs-home-hero">
					<p className="docs-eyebrow">{t('docs.home.eyebrow')}</p>
					<h1 className="docs-home-title">{t('docs.home.title')}</h1>
					<p className="docs-home-description">{t('docs.home.description')}</p>
					<DocsSearch variant="hero" />
				</header>

				<section aria-labelledby="docs-quick-links" className="mt-10">
					<h2 id="docs-quick-links" className="docs-section-title">
						{t('docs.home.quickTitle')}
					</h2>
					<div className="mt-4 grid gap-4 sm:grid-cols-3">
						{quickLinks.map(({ slug, icon: Icon }) => {
							const article = getDocsArticlesForCategory('start')
								.concat(getDocsArticlesForCategory('trust'), getDocsArticlesForCategory('help'))
								.find((entry) => entry.slug === slug);
							if (!article) return null;
							return (
								<Link key={slug} to={article.path} className="docs-quick-card">
									<Icon className="size-5 text-brand" aria-hidden="true" />
									<span className="mt-3 block font-bold text-ink">
										{article.title[language] ?? article.title.en}
									</span>
									<span className="mt-1 block text-sm text-muted">
										{article.description[language] ?? article.description.en}
									</span>
									<span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-ink">
										{t('docs.home.openArticle')}
										<ArrowRight className="size-4" aria-hidden="true" />
									</span>
								</Link>
							);
						})}
					</div>
				</section>

				<section aria-labelledby="docs-popular-heading" className="mt-12">
					<h2 id="docs-popular-heading" className="docs-section-title">
						{t('docs.home.popularTitle')}
					</h2>
					<p className="mt-1 text-sm text-muted">{t('docs.home.popularDescription')}</p>
					<div className="mt-4 grid gap-4 sm:grid-cols-3">
						{popularGuides.map((article) => (
							<Link key={article.id} to={article.path} className="docs-quick-card">
								<span className="block font-bold text-ink">
									{article.title[language] ?? article.title.en}
								</span>
								<span className="mt-1 block text-sm text-muted">
									{article.description[language] ?? article.description.en}
								</span>
								<span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-ink">
									{t('docs.home.openArticle')}
									<ArrowRight className="size-4" aria-hidden="true" />
								</span>
							</Link>
						))}
					</div>
				</section>

				<section aria-labelledby="docs-categories-heading" className="mt-12">
					<h2 id="docs-categories-heading" className="docs-section-title">
						{t('docs.home.categoriesTitle')}
					</h2>
					<div className="mt-4 grid gap-5 md:grid-cols-2">
						{DOCS_CATEGORIES.map((category) => {
							const articles = getDocsArticlesForCategory(category.id);
							return (
								<section
									key={category.id}
									id={`docs-category-${category.id}`}
									className="docs-category-card"
									aria-labelledby={`docs-category-title-${category.id}`}
								>
									<h3 id={`docs-category-title-${category.id}`} className="font-bold text-ink">
										{category.title[language] ?? category.title.en}
									</h3>
									<p className="mt-1 text-sm text-muted">
										{category.description[language] ?? category.description.en}
									</p>
									<ul className="mt-4 space-y-2">
										{articles.map((article) => (
											<li key={article.id}>
												<Link to={article.path} className="docs-category-link">
													<span className="font-semibold text-ink">
														{article.title[language] ?? article.title.en}
													</span>
													<span className="mt-0.5 block text-sm text-muted">
														{article.description[language] ?? article.description.en}
													</span>
												</Link>
											</li>
										))}
									</ul>
								</section>
							);
						})}
					</div>
				</section>
			</div>
		</DocsShell>
	);
}
