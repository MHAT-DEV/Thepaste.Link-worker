import { ArrowLeft, Lock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { formatDateTime } from '../../i18n/format';
import { buttonClass } from '../../lib/ui';
import { getPastePublicUrl, resolveTextSharingFormat, type PasteData } from '../../shared/pastes';
import { CopyButton } from '../links/CopyButton';
import { Badge } from '../ui/Badge';
import { PasteContent } from './PasteContent';
import { PasteDownloadButton, buildPasteDownloadFilename } from './PasteDownloadButton';

interface PasteDetailViewProps {
	paste: PasteData;
}

function isExpired(paste: PasteData, nowMs: number): boolean {
	if (paste.expiresAt === null) return false;
	const expiresMs = Date.parse(paste.expiresAt);
	return Number.isNaN(expiresMs) || expiresMs <= nowMs;
}

export function PasteDetailView({ paste }: PasteDetailViewProps) {
	const { t, i18n } = useTranslation();
	const locale = i18n.resolvedLanguage ?? i18n.language;
	const title = paste.title.trim().length > 0 ? paste.title : t('pastes.viewer.untitled');
	const shareUrl = getPastePublicUrl(paste.id);
	const formatDate = (value: string): string =>
		formatDateTime(value, locale, { dateStyle: 'medium', timeStyle: 'short' });
	const expired = isExpired(paste, Date.now());

	return (
		<article
			className="paste-document pb-20 sm:pb-24"
			aria-label={t('pastes.viewer.documentLabel', { title })}
		>
			<header className="border-b border-line pb-7">
				<div className="flex flex-wrap items-center gap-2">
					<Badge tone="accent">{t('pastes.viewer.eyebrow')}</Badge>
					<Badge tone="neutral">
						{t(
							`pastes.formats.${resolveTextSharingFormat(paste.contentType, paste.syntaxLanguage)}`,
						)}
					</Badge>
					{paste.contentType === 'code' ? (
						<Badge tone="outline">{t(`pastes.languages.${paste.syntaxLanguage}`)}</Badge>
					) : null}
					<Badge tone={paste.visibility === 'private' ? 'danger' : 'success'}>
						{t(`pastes.visibility.${paste.visibility}`)}
					</Badge>
					{paste.expiresAt !== null ? (
						<Badge tone={expired ? 'danger' : 'warning'}>
							{expired
								? t('pastes.viewer.expiresExpired')
								: t('pastes.viewer.expiresAt', { date: formatDate(paste.expiresAt) })}
						</Badge>
					) : null}
				</div>

				<div className="mt-5 flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
					<div className="min-w-0">
						<h1 className="text-balance break-words text-3xl font-bold leading-[1.1] tracking-[-0.04em] text-ink sm:text-4xl">
							{title}
						</h1>
						<dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted">
							<div className="flex items-center gap-1.5">
								<dt className="font-semibold">{t('pastes.viewer.createdAt')}:</dt>
								<dd>
									<time dateTime={paste.createdAt}>{formatDate(paste.createdAt)}</time>
								</dd>
							</div>
							<div className="flex items-center gap-1.5">
								<dt className="font-semibold">{t('pastes.viewer.updatedAt')}:</dt>
								<dd>
									<time dateTime={paste.updatedAt}>{formatDate(paste.updatedAt)}</time>
								</dd>
							</div>
							<div className="flex items-center gap-1.5">
								<dt className="font-semibold">{t('pastes.viewer.expiresAtLabel')}:</dt>
								<dd>
									{paste.expiresAt !== null ? (
										<time dateTime={paste.expiresAt}>{formatDate(paste.expiresAt)}</time>
									) : (
										t('pastes.expirationOptions.never')
									)}
								</dd>
							</div>
						</dl>
					</div>
					<div className="flex flex-wrap items-center gap-2.5 lg:justify-end">
						<CopyButton
							value={paste.content}
							label={t('pastes.viewer.copyContent')}
							copiedLabel={t('pastes.viewer.copied')}
							errorLabel={t('pastes.viewer.copyError')}
						/>
						<PasteDownloadButton
							filename={buildPasteDownloadFilename(title, paste.id)}
							content={paste.content}
						/>
					</div>
				</div>

				<div className="mt-5 flex flex-wrap items-center gap-2.5">
					<span className="font-mono text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-muted">
						{t('pastes.viewer.shareLabel')}
					</span>
					<a
						href={shareUrl}
						target="_blank"
						rel="noreferrer"
						className="break-all font-mono text-xs font-semibold text-brand underline underline-offset-4 hover:text-brand-strong"
					>
						{shareUrl}
					</a>
					<CopyButton
						value={shareUrl}
						label={t('pastes.viewer.copyLink')}
						copiedLabel={t('pastes.viewer.copied')}
						errorLabel={t('pastes.viewer.copyError')}
					/>
				</div>

				{paste.visibility === 'private' ? (
					<p className="mt-4 inline-flex items-start gap-2 border-l-2 border-info pl-3 text-xs leading-relaxed text-muted">
						<Lock className="mt-0.5 size-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
						{t('pastes.viewer.privateNote')}
					</p>
				) : null}
			</header>

			<div className="mt-6">
				<PasteContent
					content={paste.content}
					contentType={paste.contentType}
					syntaxLanguage={paste.syntaxLanguage}
				/>
			</div>

			<footer className="mt-7 flex flex-wrap items-center gap-3 border-t border-line pt-5">
				<Link to="/" className={buttonClass('secondary', 'md')}>
					<ArrowLeft className="size-4" strokeWidth={1.75} aria-hidden="true" />
					{t('pastes.viewer.backHome')}
				</Link>
				{paste.isOwner ? (
					<Link to="/pastes" className={buttonClass('ghost', 'md')}>
						{t('pastes.viewer.managePastes')}
					</Link>
				) : null}
			</footer>
		</article>
	);
}
