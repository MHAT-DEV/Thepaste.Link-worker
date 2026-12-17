import { ArrowLeft, Clock, RotateCw, SearchX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { PasteDetailView } from '../components/pastes/PasteDetailView';
import { translateApiError } from '../i18n/apiErrors';
import { fetchPaste, normalizeApiError, unlockPaste } from '../lib/api';
import { buttonClass } from '../lib/ui';
import { PasswordGate } from '../components/PasswordGate';
import { StatusSheet } from '../components/ui/StatusSheet';
import { API_ERROR_CODES, type ApiErrorParams } from '../shared/api';
import type { PasteData } from '../shared/pastes';

type BrowserDocument = {
	title: string;
	querySelector(selector: string): { setAttribute(name: string, value: string): void } | null;
};

function browserDocument(): BrowserDocument | null {
	return (globalThis as { document?: BrowserDocument }).document ?? null;
}

type PasteState =
	| { status: 'loading'; id: string }
	| { status: 'ready'; id: string; paste: PasteData }
	| { status: 'notFound'; id: string }
	| { status: 'expired'; id: string }
	| { status: 'password'; id: string }
	| { status: 'error'; id: string; errorCode: string; errorParams?: ApiErrorParams };

interface PublicPastePageProps {
	initialPaste?: PasteData;
	initialStatus?: 'loading' | 'notFound' | 'expired';
}

export function PublicPastePage({ initialPaste, initialStatus }: PublicPastePageProps) {
	const { t, i18n } = useTranslation();
	const { pasteId = '' } = useParams<{ pasteId: string }>();
	const [state, setState] = useState<PasteState>(() => {
		if (initialPaste) return { status: 'ready', id: pasteId || initialPaste.id, paste: initialPaste };
		if (initialStatus === 'notFound') return { status: 'notFound', id: pasteId };
		if (initialStatus === 'expired') return { status: 'expired', id: pasteId };
		return { status: 'loading', id: pasteId };
	});
	const [reloadKey, setReloadKey] = useState(0);

	useEffect(() => {
		if (initialPaste || initialStatus) return;
		if (!pasteId) {
			setState({ status: 'notFound', id: pasteId });
			return;
		}
		const controller = new AbortController();
		setState({ status: 'loading', id: pasteId });

		fetchPaste(pasteId, controller.signal)
			.then((paste) => {
				if (controller.signal.aborted) return;
				setState({ status: 'ready', id: pasteId, paste });
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				const normalized = normalizeApiError(error);
				if (
					normalized.code === API_ERROR_CODES.PASTE_NOT_FOUND ||
					normalized.code === API_ERROR_CODES.API_NOT_FOUND
				) {
					setState({ status: 'notFound', id: pasteId });
					return;
				}
				if (normalized.code === API_ERROR_CODES.PASTE_EXPIRED) {
					setState({ status: 'expired', id: pasteId });
					return;
				}
				if (normalized.code === API_ERROR_CODES.PASSWORD_REQUIRED) {
					setState({ status: 'password', id: pasteId });
					return;
				}
				setState({
					status: 'error',
					id: pasteId,
					errorCode: normalized.code,
					errorParams: normalized.params,
				});
			});

		return () => controller.abort();
	}, [pasteId, reloadKey, initialPaste, initialStatus]);

	useEffect(() => {
		const doc = browserDocument();
		if (!doc) return;
		const meta = doc.querySelector('meta[name="description"]');
		if (state.status === 'ready') {
			const title = state.paste.title.trim().length > 0
				? state.paste.title.trim()
				: t('pastes.viewer.untitled');
			doc.title = `${title} - thePaste.link`;
			meta?.setAttribute('content', t('pastes.viewer.metaDescription', { title }));
			return;
		}
		if (state.status === 'loading') {
			doc.title = t('pastes.viewer.loadingTitle');
			meta?.setAttribute('content', t('pastes.viewer.loading'));
			return;
		}
		if (state.status === 'notFound') {
			doc.title = `${t('pastes.viewer.notFoundTitle')} - thePaste.link`;
			meta?.setAttribute('content', t('pastes.viewer.notFoundBody'));
			return;
		}
		if (state.status === 'expired') {
			doc.title = `${t('pastes.viewer.expiredTitle')} - thePaste.link`;
			meta?.setAttribute('content', t('pastes.viewer.expiredBody'));
			return;
		}
		doc.title = `${t('pastes.viewer.errorTitle')} - thePaste.link`;
		meta?.setAttribute('content', t('pastes.viewer.errorTitle'));
	}, [state, t, i18n.resolvedLanguage]);

	const effectiveState: PasteState =
		state.id === pasteId || (!pasteId && state.status !== 'loading')
			? state
			: { status: 'loading', id: pasteId };

	if (effectiveState.status === 'ready') {
		return (
			<section className="mx-auto w-full max-w-[64rem] pt-0">
				<PasteDetailView paste={effectiveState.paste} />
			</section>
		);
	}

	if (effectiveState.status === 'password') {
		return (
			<PasswordGate
				title={t('passwordGate.pasteTitle')}
				body={t('passwordGate.pasteBody')}
				submitLabel={t('passwordGate.pasteSubmit')}
				onSubmit={async (password) => {
					await unlockPaste(pasteId, password);
					setState({ status: 'loading', id: pasteId });
					setReloadKey((key) => key + 1);
				}}
			/>
		);
	}

	if (effectiveState.status === 'loading') {
		return (
			<StatusSheet
				eyebrow={t('pastes.viewer.eyebrow')}
				title={t('pastes.viewer.loadingTitle')}
				body={t('pastes.viewer.loading')}
				loading
			/>
		);
	}

	if (effectiveState.status === 'notFound') {
		return (
			<StatusSheet
				eyebrow={t('pastes.viewer.eyebrow')}
				code={t('pastes.viewer.notFoundCode')}
				icon={SearchX}
				title={t('pastes.viewer.notFoundTitle')}
				body={t('pastes.viewer.notFoundBody')}
				action={
					<Link to="/" className={buttonClass('primary', 'md')}>
						<ArrowLeft className="size-4" aria-hidden="true" />
						{t('pastes.viewer.backHome')}
					</Link>
				}
			/>
		);
	}

	if (effectiveState.status === 'expired') {
		return (
			<StatusSheet
				eyebrow={t('pastes.viewer.eyebrow')}
				code={t('pastes.viewer.expiredCode')}
				icon={Clock}
				title={t('pastes.viewer.expiredTitle')}
				body={t('pastes.viewer.expiredBody')}
				action={
					<Link to="/" className={buttonClass('primary', 'md')}>
						<ArrowLeft className="size-4" aria-hidden="true" />
						{t('pastes.viewer.backHome')}
					</Link>
				}
			/>
		);
	}

	return (
		<StatusSheet
			eyebrow={t('pastes.viewer.eyebrow')}
			title={t('pastes.viewer.errorTitle')}
			body={translateApiError(t, effectiveState.errorCode, effectiveState.errorParams)}
			tone="error"
			action={
				<button
					type="button"
					onClick={() => setReloadKey((value) => value + 1)}
					className={buttonClass('primary', 'md')}
				>
					<RotateCw className="size-4" aria-hidden="true" />
					{t('pastes.viewer.retry')}
				</button>
			}
		/>
	);
}
