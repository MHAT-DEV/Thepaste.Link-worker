import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { shellClass } from '../lib/ui';

const footerLinkClass =
	'rounded-sm text-muted underline-offset-4 transition-colors hover:text-brand hover:underline';

export function SiteFooter() {
	const { t } = useTranslation();
	const year = new Date().getFullYear();

	return (
		<footer className="border-t border-line/80">
			<div
				className={`${shellClass} flex flex-col gap-6 py-9 sm:flex-row sm:items-end sm:justify-between`}
			>
				<div className="space-y-3">
					<p className="flex items-center gap-2 text-sm font-medium text-ink">
						<span className="tp-signal" aria-hidden="true" />
						{t('footer.tagline')}
					</p>
					<nav aria-label={t('footer.navigationLabel')}>
						<ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
							<li>
								<Link to="/docs" className={footerLinkClass}>
									{t('footer.documentation')}
								</Link>
							</li>
							<li>
								<Link to="/docs/faq" className={footerLinkClass}>
									{t('footer.faq')}
								</Link>
							</li>
							<li>
								<Link to="/feedback" className={footerLinkClass}>
									{t('footer.feedback')}
								</Link>
							</li>
							<li>
								<Link to="/appeal" className={footerLinkClass}>
									{t('navigation.appeals')}
								</Link>
							</li>
						</ul>
					</nav>
				</div>
				<div className="space-y-0.5 text-xs text-subtle sm:text-right">
					<p>{t('footer.copyright', { year })}</p>
					<p>{t('footer.note')}</p>
				</div>
			</div>
		</footer>
	);
}
