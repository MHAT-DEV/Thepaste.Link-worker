import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { secondaryButtonClass } from '../../lib/ui';
import { getPastePublicPath, getPastePublicUrl, type PasteData } from '../../shared/pastes';
import { FormBanner } from '../auth/FormBanner';
import { CopyButton } from '../links/CopyButton';
import { SharePanel } from '../share/SharePanel';

export function PasteResult({
	paste,
	onCreateAnother,
	onSwitchCreation,
}: {
	paste: PasteData;
	onCreateAnother: () => void;
	onSwitchCreation?: (mode: 'links' | 'pastes') => void;
}) {
	const { t } = useTranslation();
	const publicUrl = getPastePublicUrl(paste.id);
	const publicPath = getPastePublicPath(paste.id);
	const isPrivate = paste.visibility === 'private';
	return (
		<div className="space-y-4" data-creation-view="result">
			<FormBanner tone="success">
				<p className="font-semibold">{t('pastes.editor.successTitle')}</p>
				<div className="mt-3 space-y-2">
					<p className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-muted">
						{t('pastes.editor.shareLabel')}
					</p>
					<div className="flex flex-wrap items-center gap-3">
						<a
							href={publicPath}
							className="break-all font-mono text-base font-semibold text-brand underline underline-offset-4 hover:text-brand-strong"
						>
							{publicUrl}
						</a>
						<CopyButton
							value={publicUrl}
							label={t('pastes.viewer.copyLink')}
							copiedLabel={t('pastes.viewer.copied')}
							errorLabel={t('pastes.viewer.copyError')}
						/>
						<SharePanel
							url={publicUrl}
							resourceType="paste"
							title={isPrivate ? undefined : paste.title || undefined}
							requiresPassword={paste.passwordProtected}
							isPrivate={isPrivate}
						/>
					</div>
					{isPrivate ? (
						<p className="text-xs leading-relaxed text-muted">{t('pastes.editor.successPrivateNote')}</p>
					) : null}
					{paste.passwordProtected ? (
						<p className="text-xs leading-relaxed text-muted">
							{t('share.privacy.passwordNotice')}
						</p>
					) : null}
				</div>
			</FormBanner>
			<div
				className="flex flex-wrap items-center gap-2.5"
				role="group"
				aria-label={t('pastes.editor.resultActionsLabel')}
			>
				<Link to={publicPath} className={secondaryButtonClass}>
					{t('pastes.editor.viewPaste')}
				</Link>
				<button type="button" onClick={onCreateAnother} className={secondaryButtonClass}>
					{t('pastes.editor.createAnother')}
				</button>
				<button
					type="button"
					onClick={() => onSwitchCreation?.('links')}
					className={secondaryButtonClass}
				>
					{t('pastes.editor.shortenAnotherLink')}
				</button>
			</div>
		</div>
	);
}
