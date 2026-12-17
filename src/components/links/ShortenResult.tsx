import { useTranslation } from 'react-i18next';
import { secondaryButtonClass } from '../../lib/ui';
import type { ShortLinkData } from '../../shared/links';
import { FormBanner } from '../auth/FormBanner';
import { SharePanel } from '../share/SharePanel';
import { CopyButton } from './CopyButton';

export function ShortenResult({
	link,
	onCreateAnother,
	onSwitchCreation,
}: {
	link: ShortLinkData;
	onCreateAnother: () => void;
	onSwitchCreation?: (mode: 'links' | 'pastes') => void;
}) {
	const { t } = useTranslation();
	return (
		<div className="space-y-4" data-creation-view="result">
			<FormBanner tone="success">
				<p className="font-semibold">{t('links.shortener.successTitle')}</p>
				<div className="mt-3 space-y-2">
					<p className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-muted">
						{t('links.shortener.shortLinkLabel')}
					</p>
					<div className="flex flex-wrap items-center gap-3">
						<a
							href={link.shortUrl}
							target="_blank"
							rel="noreferrer"
							className="break-all font-mono text-base font-semibold text-brand underline underline-offset-4 hover:text-brand-strong"
						>
							{link.shortUrl}
						</a>
						<CopyButton
							value={link.shortUrl}
							label={t('links.shortener.copy')}
							copiedLabel={t('links.shortener.copied')}
							errorLabel={t('links.shortener.copyError')}
						/>
						<SharePanel
							url={link.shortUrl}
							resourceType="link"
							requiresPassword={link.passwordProtected}
						/>
					</div>
					{link.passwordProtected ? (
						<p className="text-xs leading-relaxed text-muted">
							{t('share.privacy.passwordNotice')}
						</p>
					) : null}
					<p className="break-all text-xs text-muted">
						<span className="font-semibold">{t('links.shortener.successDestination')}:</span>{' '}
						{link.originalUrl}
					</p>
				</div>
			</FormBanner>
			<div
				className="flex flex-wrap items-center gap-2.5"
				role="group"
				aria-label={t('links.shortener.resultActionsLabel')}
			>
				<button type="button" onClick={onCreateAnother} className={secondaryButtonClass}>
					{t('links.shortener.createAnother')}
				</button>
				<button
					type="button"
					onClick={() => onSwitchCreation?.('pastes')}
					className={secondaryButtonClass}
				>
					{t('links.shortener.shareAnotherPaste')}
				</button>
			</div>
		</div>
	);
}
