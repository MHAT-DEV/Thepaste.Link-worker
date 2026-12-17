import { ArrowLeft, ArrowRight, Clock3 } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { getDocsArticle, getDocsContent, getDocsNeighbors, getRelatedDocsArticles } from '../../content/docs/content';
import { getDocsCategory, type DocsLanguage } from '../../content/docs/manifest';
import { ArticleFeedback } from '../../components/docs/ArticleFeedback';
import { DocsMarkdown } from '../../components/docs/DocsMarkdown';
import { DocsSearch } from '../../components/docs/DocsSearch';
import { DocsShell } from '../../components/docs/DocsShell';
import { extractDocsHeadings, type DocsHeading } from '../../lib/docs/markdown';
import { parseFaqMarkdown } from '../../lib/docs/faq';
import { resolveDocsUiLanguage } from './DocsHomePage';

function formatUpdatedDate(value: string, language: DocsLanguage): string {
	try {
		return new Intl.DateTimeFormat(language === 'th' ? 'th-TH' : 'en-US', {
			dateStyle: 'medium',
			timeZone: 'UTC',
		}).format(new Date(`${value}T00:00:00Z`));
	} catch {
		return value;
	}
}

function DocsBreadcrumbs({
	categoryId,
	title,
}: {
	categoryId?: string;
	title?: string;
}) {
	const { t, i18n } = useTranslation();
	const language = resolveDocsUiLanguage(i18n);
	const category = categoryId ? getDocsCategory(categoryId as never) : undefined;
	return (
		<nav aria-label={t('docs.breadcrumbs.label')} className="docs-breadcrumbs">
			<ol>
				<li>
					<Link to="/docs" className="docs-breadcrumb-link">
						{t('docs.breadcrumbs.home')}
					</Link>
				</li>
				{category ? (
					<li aria-hidden="true" className="docs-breadcrumb-separator">
						/
					</li>
				) : null}
				{category ? (
					<li>
						<Link to={`/docs#docs-category-${category.id}`} className="docs-breadcrumb-link">
							{category.title[language] ?? category.title.en}
						</Link>
					</li>
				) : null}
				{title ? (
					<li aria-hidden="true" className="docs-breadcrumb-separator">
						/
					</li>
				) : null}
				{title ? (
					<li aria-current="page" className="docs-breadcrumb-current">
						{title}
					</li>
				) : null}
			</ol>
		</nav>
	);
}

function DocsArticleNav({ slug }: { slug: string }) {
	const { t, i18n } = useTranslation();
	const language = resolveDocsUiLanguage(i18n);
	const { previous, next } = getDocsNeighbors(slug);
	if (!previous && !next) return null;
	return (
		<nav aria-label={t('docs.nav.label')} className="docs-article-nav">
			{previous ? (
				<Link to={previous.path} className="docs-article-nav-link">
					<span className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-[0.12em] text-muted">
						<ArrowLeft className="size-3.5" aria-hidden="true" />
						{t('docs.nav.previous')}
					</span>
					<span className="mt-1 block font-bold text-ink">
						{previous.title[language] ?? previous.title.en}
					</span>
				</Link>
			) : (
				<span />
			)}
			{next ? (
				<Link to={next.path} className="docs-article-nav-link text-right">
					<span className="inline-flex items-center justify-end gap-1 text-xs font-semibold uppercase tracking-[0.12em] text-muted">
						{t('docs.nav.next')}
						<ArrowRight className="size-3.5" aria-hidden="true" />
					</span>
					<span className="mt-1 block font-bold text-ink">
						{next.title[language] ?? next.title.en}
					</span>
				</Link>
			) : (
				<span />
			)}
		</nav>
	);
}

function RelatedArticles({ slug }: { slug: string }) {
	const { t, i18n } = useTranslation();
	const language = resolveDocsUiLanguage(i18n);
	const article = getDocsArticle(slug, language);
	if (!article) return null;
	const related = getRelatedDocsArticles(article.meta);
	if (related.length === 0) return null;
	return (
		<section aria-labelledby="docs-related-heading" className="mt-10">
			<h2 id="docs-related-heading" className="docs-section-title">
				{t('docs.related.title')}
			</h2>
			<ul className="mt-4 grid gap-3 sm:grid-cols-2">
				{related.map((entry) => (
					<li key={entry.id}>
						<Link to={entry.path} className="docs-related-card">
							<span className="font-bold text-ink">{entry.title[language] ?? entry.title.en}</span>
							<span className="mt-1 block text-sm text-muted">
								{entry.description[language] ?? entry.description.en}
							</span>
						</Link>
					</li>
				))}
			</ul>
		</section>
	);
}

function ArticleHeader({
	title,
	description,
	updatedAt,
	eyebrow,
	tags,
}: {
	title: string;
	description: string;
	updatedAt: string;
	eyebrow: string;
	tags?: readonly string[];
}) {
	const { t, i18n } = useTranslation();
	const language = resolveDocsUiLanguage(i18n);
	return (
		<header className="docs-article-header">
			<p className="docs-eyebrow">{eyebrow}</p>
			<h1 className="docs-article-title">{title}</h1>
			<p className="docs-article-description">{description}</p>
			<div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
				<span className="inline-flex items-center gap-1.5">
					<Clock3 className="size-3.5" aria-hidden="true" />
					{t('docs.article.updated', { date: formatUpdatedDate(updatedAt, language) })}
				</span>
				{tags && tags.length > 0 ? (
					<ul className="flex flex-wrap gap-1.5" aria-label={t('docs.article.tagsLabel')}>
						{tags.map((tag) => (
							<li key={tag} className="docs-tag">
								{tag}
							</li>
						))}
					</ul>
				) : null}
			</div>
		</header>
	);
}

function DocsMissingContent({ reason }: { reason: 'article' | 'translation' }) {
	const { t } = useTranslation();
	return (
		<div className="docs-missing">
			<DocsBreadcrumbs title={t('docs.missing.breadcrumb')} />
			<p className="docs-eyebrow">{t('docs.missing.eyebrow')}</p>
			<h1 className="docs-article-title">{t('docs.missing.title')}</h1>
			<p className="docs-article-description">
				{reason === 'translation' ? t('docs.missing.translationBody') : t('docs.missing.body')}
			</p>
			<Link to="/docs" className="docs-primary-link mt-6">
				<ArrowLeft className="size-4" aria-hidden="true" />
				{t('docs.missing.back')}
			</Link>
			<div className="mt-8">
				<DocsSearch variant="compact" />
			</div>
		</div>
	);
}

export function DocsArticleRoute({
	section,
	fixedSlug,
}: {
	section?: 'guides' | 'features';
	fixedSlug?: string;
}) {
	const { t, i18n } = useTranslation();
	const params = useParams<{ slug?: string }>();
	const language = resolveDocsUiLanguage(i18n);
	let decodedParam = params.slug ?? '';
	try {
		decodedParam = decodeURIComponent(decodedParam);
	} catch {
		decodedParam = '';
	}
	const slug = fixedSlug ?? (section ? `${section}/${decodedParam}` : decodedParam);
	const article = slug ? getDocsArticle(slug, language) : undefined;

	if (!article || (section && !decodedParam) || (!fixedSlug && !section)) {
		return (
			<DocsShell activeSlug={slug}>
				<DocsMissingContent reason="article" />
			</DocsShell>
		);
	}

	const title = article.meta.title[language] ?? article.meta.title.en;
	const description = article.meta.description[language] ?? article.meta.description.en;
	const category = getDocsCategory(article.meta.categoryId);
	const categoryTitle = category.title[language] ?? category.title.en;

	if (article.meta.slug === 'faq') {
		return <DocsFaqArticle title={title} description={description} slug={article.meta.slug} />;
	}

	const headings = extractDocsHeadings(article.content);
	const toc: DocsHeading[] = headings.filter((heading) => heading.level <= 3);

	return (
		<DocsShell activeSlug={article.meta.slug} toc={toc}>
			<DocsBreadcrumbs categoryId={article.meta.categoryId} title={title} />
			<ArticleHeader
				title={title}
				description={description}
				updatedAt={article.meta.updatedAt}
				eyebrow={categoryTitle}
				tags={article.meta.tags}
			/>
			{article.usedFallback ? (
				<p role="status" className="docs-fallback-notice">
					{t('docs.article.fallbackNotice')}
				</p>
			) : null}
			<article className="mt-6">
				<DocsMarkdown content={article.content} />
			</article>
			<ArticleFeedback articleId={article.meta.id} language={language} />
			<DocsArticleNav slug={article.meta.slug} />
			<RelatedArticles slug={article.meta.slug} />
		</DocsShell>
	);
}

function DocsFaqArticle({
	title,
	description,
	slug,
}: {
	title: string;
	description: string;
	slug: string;
}) {
	const { i18n } = useTranslation();
	const language = resolveDocsUiLanguage(i18n);
	const article = getDocsArticle(slug, language);
	const faqMarkdown = useMemo(
		() => (article ? article.content : getDocsContent(slug, language) ?? getDocsContent(slug, 'en') ?? ''),
		[article, slug, language],
	);
	const sections = useMemo(() => parseFaqMarkdown(faqMarkdown), [faqMarkdown]);
	const toc: DocsHeading[] = sections.map((section) => ({
		id: section.id,
		text: section.title,
		level: 2,
	}));
	const category = getDocsCategory('help');

	return (
		<DocsShell activeSlug={slug} toc={toc}>
			<DocsBreadcrumbs categoryId={category.id} title={title} />
			<ArticleHeader
				title={title}
				description={description}
				updatedAt={article?.meta.updatedAt ?? '2026-12-17'}
				eyebrow={category.title[language] ?? category.title.en}
				tags={article?.meta.tags}
			/>
			<div className="docs-faq-search">
				<DocsSearch variant="compact" />
			</div>
			<div className="docs-faq">
				{sections.map((section) => (
					<section key={section.id} aria-labelledby={section.id} className="docs-faq-section">
						<h2 id={section.id} className="docs-heading docs-heading-h2 scroll-mt-24">
							{section.title}
						</h2>
						<div className="mt-4 space-y-3">
							{section.entries.map((entry) => (
								<details key={entry.id} id={entry.id} className="docs-faq-item scroll-mt-24">
									<summary className="docs-faq-question">{entry.question}</summary>
									<div className="docs-faq-answer">
										<DocsMarkdown content={entry.answer} />
									</div>
								</details>
							))}
						</div>
					</section>
				))}
			</div>
			<ArticleFeedback articleId={slug} language={language} />
			<DocsArticleNav slug={slug} />
			<RelatedArticles slug={slug} />
		</DocsShell>
	);
}

export function DocsNotFoundPage() {
	return (
		<DocsShell>
			<DocsMissingContent reason="article" />
		</DocsShell>
	);
}
