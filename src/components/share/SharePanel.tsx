import { Share2, X } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { copyTextToClipboard } from '../../lib/clipboard';
import {
	buildShareTargets,
	invokeNativeShare,
	supportsNativeShare,
	type NativeShareNavigator,
	type SharePlatform,
} from '../../lib/share';
import { buttonClass } from '../../lib/ui';

interface SharePanelProps {
	url: string;
	resourceType: 'link' | 'paste' | 'bio';
	title?: string;
	requiresPassword: boolean;
	isPrivate?: boolean;
}

interface WindowLike {
	addEventListener(type: string, listener: (event: { key?: string }) => void): void;
	removeEventListener(type: string, listener: (event: { key?: string }) => void): void;
}

function getWindow(): WindowLike | undefined {
	return (globalThis as unknown as { window?: WindowLike }).window;
}

function getNavigator(): NativeShareNavigator | undefined {
	return (globalThis as unknown as { navigator?: NativeShareNavigator }).navigator;
}

function glyphPath(platform: SharePlatform): string {
	switch (platform) {
		case 'facebook':
			return 'M14 8h2V5h-2.2C11.7 5 10 6.7 10 8.8V11H8v3h2v6h3v-6h2.1l.4-3H13V9.2c0-.7.4-1.2 1-1.2Z';
		case 'x':
			return 'M5 4h4.2l4 5.5L17.8 4H20l-5.9 7.1L20.5 20h-4.2l-4.3-5.9L6.9 20H4.7l6.2-7.5L5 4Z';
		case 'line':
			return 'M12 4C6.9 4 3 7.1 3 11c0 3.4 3 6.3 7.1 6.9.3.1.7.2.8.5.1.2.1.6 0 .8l-.1.5c0 .4-.2 1.3 1.1.7 1.3-.6 7.1-4.2 8.9-7.2.5-.9.8-1.8.8-2.7C21.6 7.1 17.1 4 12 4Zm-3.6 9.3H6.5V8.7h1.1v4.6Zm1.8 0H9.1V8.7h1.1v4.6Zm4.5 0h-1l-2.1-2.9v2.9h-1.1V8.7h1l2.1 2.9V8.7h1.1v4.6Zm2.8-3.5h-1.8v.8h1.8v1.1h-1.8v.5h1.8v1.1h-2.9V8.7h2.9v1.1Z';
		case 'telegram':
			return 'M20.5 4.3 3.7 10.8c-1.1.4-1.1 1.4-.2 1.7l4.3 1.3 1.6 5c.2.5.4.7.9.7.4 0 .6-.2.8-.5l2.1-2 4.4 3.3c.8.4 1.4.2 1.6-.8l2.9-13.6c.3-1.2-.5-1.8-1.6-1.6ZM8.8 13.5l8.4-5.3c.4-.3.8-.1.5.2l-6.9 6.3-.3 3-1.7-4.2Z';
		case 'whatsapp':
			return 'M12 3.5a8.5 8.5 0 0 0-7.3 12.9L3.5 20.5l4.3-1.1A8.5 8.5 0 1 0 12 3.5Zm0 15.2a6.7 6.7 0 0 1-3.4-.9l-.3-.2-2.5.6.7-2.4-.2-.3a6.7 6.7 0 1 1 5.7 3.2Zm3.7-4.9c-.2-.1-1.2-.6-1.4-.7-.2-.1-.3-.1-.5.1-.1.2-.5.7-.6.8-.1.1-.3.1-.5 0-.2-.1-1-.4-1.9-1.2-.7-.6-1.2-1.4-1.3-1.6-.1-.2 0-.4.1-.5l.4-.4c.1-.1.1-.2.2-.4 0-.2 0-.3 0-.4 0-.1-.5-1.2-.7-1.6-.2-.4-.4-.4-.5-.4h-.4c-.1 0-.4.1-.6.3-.2.2-.8.8-.8 1.9s.8 2.2.9 2.4c.1.2 1.6 2.5 4 3.5.6.2 1 .4 1.3.5.5.2 1 .1 1.4.1.4-.1 1.2-.5 1.4-1 .2-.5.2-.9.1-1-.1-.1-.2-.2-.4-.3Z';
		case 'reddit':
			return 'M20.5 12.1a1.8 1.8 0 0 0-3.1-1.2c-1.3-.9-3-1.4-4.8-1.5l.9-2.8 2.4.6a1.3 1.3 0 1 0 .2-1l-3-.7c-.2 0-.4.1-.4.3l-1 3.5c-1.9.1-3.6.6-4.9 1.5a1.8 1.8 0 1 0-2.1 2.8 3.7 3.7 0 0 0-.1.8c0 2.7 3.1 4.9 6.9 4.9s6.9-2.2 6.9-4.9c0-.3 0-.5-.1-.8.7-.3 1.2-1 1.2-1.8ZM9.2 13.4a1.1 1.1 0 1 1 0-2.2 1.1 1.1 0 0 1 0 2.2Zm5.6 2.8c-.7.7-1.9 1-3 1s-2.3-.3-3-1c-.1-.2-.1-.4.1-.5.2-.1.4-.1.5.1.5.5 1.4.8 2.4.8s1.9-.3 2.4-.8c.1-.2.4-.2.5-.1.2.1.2.3.1.5Zm.2-2.8a1.1 1.1 0 1 1 0-2.2 1.1 1.1 0 0 1 0 2.2Z';
		case 'email':
			return 'M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Zm1.5 2L12 12.6 18.5 8h-13ZM5 16h14V9.9l-6.4 4.3a1 1 0 0 1-1.1 0L5 9.9V16Z';
	}
}

function SharePlatformIcon({ platform }: { platform: SharePlatform }) {
	return (
		<svg viewBox="0 0 24 24" className="size-4 shrink-0" aria-hidden="true" focusable="false" fill="currentColor">
			<path d={glyphPath(platform)} />
		</svg>
	);
}

export function SharePanel({
	url,
	resourceType,
	title,
	requiresPassword,
	isPrivate = false,
}: SharePanelProps) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const [status, setStatus] = useState<'failed' | null>(null);
	const [copyStatus, setCopyStatus] = useState<'link' | 'text' | 'failed' | null>(null);
	const panelId = useId();
	const publicTitle = isPrivate ? undefined : title;
	const shareText = useMemo(() => {
		const base =
			publicTitle && publicTitle.trim().length > 0
				? t('share.text.withTitle', { title: publicTitle.trim() })
				: t(`share.text.${resourceType}`);
		if (isPrivate) return `${base} ${t('share.text.private')}`;
		if (requiresPassword) return `${base} ${t('share.text.password')}`;
		return base;
	}, [isPrivate, publicTitle, requiresPassword, resourceType, t]);
	const targets = useMemo(
		() => buildShareTargets({ url, text: shareText, title: publicTitle }),
		[publicTitle, shareText, url],
	);
	const nativeNavigator = getNavigator();
	const nativeSupported = supportsNativeShare(nativeNavigator);

	useEffect(() => {
		const browserWindow = getWindow();
		if (!open || !browserWindow) return;
		const handleKeyDown = (event: { key?: string }) => {
			if (event.key === 'Escape') setOpen(false);
		};
		browserWindow.addEventListener('keydown', handleKeyDown);
		return () => browserWindow.removeEventListener('keydown', handleKeyDown);
	}, [open]);

	const handleNativeShare = async () => {
		const nativeTitle =
			publicTitle ??
			(resourceType === 'paste'
				? 'thePaste.link Text Share'
				: resourceType === 'bio'
					? 'thePaste.link Bio Page'
					: 'thePaste.link Short Link');
		const outcome = await invokeNativeShare(nativeNavigator, {
			title: nativeTitle,
			text: shareText,
			url,
		});
		// A cancelled share is a normal choice: never copy or nag afterwards.
		if (outcome === 'failed') setStatus('failed');
		else setStatus(null);
	};

	const handleCopy = async (kind: 'link' | 'text') => {
		const ok = await copyTextToClipboard(kind === 'link' ? url : shareText);
		setCopyStatus(ok ? kind : 'failed');
	};

	return (
		<div className="share-control">
			<button
				type="button"
				onClick={() => {
					setOpen((current) => !current);
					setStatus(null);
					setCopyStatus(null);
				}}
				aria-expanded={open}
				aria-controls={panelId}
				aria-label={t(`share.panelLabels.${resourceType}`)}
				className={buttonClass('secondary', 'sm', 'min-h-10')}
			>
				<Share2 className="size-4" aria-hidden="true" />
				{t('share.button')}
			</button>
			{open ? (
				<div
					id={panelId}
					role="region"
					aria-label={t(`share.panelLabels.${resourceType}`)}
					className="share-panel"
				>
					<div className="mb-2 flex items-center justify-between gap-2">
						<p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">
							{t('share.button')}
						</p>
						<button
							type="button"
							onClick={() => setOpen(false)}
							aria-label={t('share.close')}
							className="inline-flex size-8 items-center justify-center rounded-card border border-line bg-surface text-ink hover:bg-surface-2"
						>
							<X className="size-4" aria-hidden="true" />
						</button>
					</div>
					{nativeSupported ? (
						<button
							type="button"
							onClick={() => void handleNativeShare()}
							className="share-native-button"
						>
							<Share2 className="size-4" aria-hidden="true" />
							{t('share.native')}
						</button>
					) : null}
					<div className="mt-2 grid grid-cols-2 gap-2">
						<button
							type="button"
							onClick={() => void handleCopy('link')}
							className="share-target"
						>
							{t('share.copyLink')}
						</button>
						<button
							type="button"
							onClick={() => void handleCopy('text')}
							className="share-target"
						>
							{t('share.copyText')}
						</button>
					</div>
					{copyStatus ? (
						<p
							role="status"
							className={`mt-2 text-sm font-medium ${
								copyStatus === 'failed' ? 'text-danger' : 'text-success'
							}`}
						>
							{copyStatus === 'failed' ? t('share.copyFailed') : t('share.copied')}
						</p>
					) : null}
					{status === 'failed' ? (
						<p role="alert" className="mt-2 text-sm font-medium text-danger">
							{t('share.shareFailed')}
						</p>
					) : null}
					<ul className="mt-2 grid grid-cols-2 gap-2">
						{targets.map((target) => {
							const label = t(`share.platforms.${target.platform}`);
							return (
								<li key={target.platform}>
									<a
										href={target.href}
										target={target.platform === 'email' ? undefined : '_blank'}
										rel="noopener noreferrer"
										aria-label={t('share.shareOn', { platform: label })}
										onClick={() => setOpen(false)}
										className="share-target"
									>
										<SharePlatformIcon platform={target.platform} />
										<span>{label}</span>
									</a>
								</li>
							);
						})}
					</ul>
					{isPrivate ? (
						<p className="mt-3 text-xs leading-relaxed text-muted">{t('share.privacy.privateNotice')}</p>
					) : requiresPassword ? (
						<p className="mt-3 text-xs leading-relaxed text-muted">{t('share.privacy.passwordNotice')}</p>
					) : null}
				</div>
			) : null}
		</div>
	);
}
