import { ArrowLeft, RotateCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { BioPreview } from '../components/bio/BioPreview';
import { buttonClass } from '../lib/ui';
import { translateApiError } from '../i18n/apiErrors';
import { fetchPublicBio, normalizeApiError, unlockBio } from '../lib/api';
import { PasswordGate } from '../components/PasswordGate';
import { StatusSheet } from '../components/ui/StatusSheet';
import { API_ERROR_CODES, type ApiErrorParams } from '../shared/api';
import type { PublicBioPageData } from '../shared/bio';

type BrowserDocument = {
	title: string;
	querySelector(selector: string): { setAttribute(name: string, value: string): void } | null;
};

function browserDocument(): BrowserDocument | null {
	return (globalThis as { document?: BrowserDocument }).document ?? null;
}

type BioState =
	| { status: 'loading' }
	| { status: 'ready'; username: string; page: PublicBioPageData }
	| { status: 'notFound'; username: string }
	| { status: 'password'; username: string }
	| {
			status: 'error';
			username: string;
			errorCode: string;
			errorParams?: ApiErrorParams;
	  };

export function PublicBioPage() {
	const { t, i18n } = useTranslation();
	const { username = '' } = useParams<{ username: string }>();
	const [state, setState] = useState<BioState>({ status: 'loading' });
	const [reloadKey, setReloadKey] = useState(0);

	useEffect(() => {
		if (!username) {
			setState({ status: 'notFound', username });
			return;
		}
		const controller = new AbortController();
		setState({ status: 'loading' });

		fetchPublicBio(username, controller.signal)
			.then((page) => {
				if (controller.signal.aborted) return;
				setState({ status: 'ready', username, page });
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				const normalized = normalizeApiError(error);
				if (
					normalized.code === API_ERROR_CODES.BIO_NOT_FOUND ||
					normalized.code === API_ERROR_CODES.API_NOT_FOUND
				) {
					setState({ status: 'notFound', username });
					return;
				}
				if (normalized.code === API_ERROR_CODES.PASSWORD_REQUIRED) {
					setState({ status: 'password', username });
					return;
				}
				setState({
					status: 'error',
					username,
					errorCode: normalized.code,
					errorParams: normalized.params,
				});
			});

		return () => controller.abort();
	}, [username, reloadKey]);

	useEffect(() => {
		const doc = browserDocument();
		if (!doc) return;
		const meta = doc.querySelector('meta[name="description"]');
		if (state.status === 'ready') {
			const page = state.page;
			const titleText = page.title.trim().length > 0 ? page.title.trim() : `@${page.username}`;
			doc.title = `${titleText} (@${page.username}) - thePaste.link`;
			const description =
				page.description.trim().length > 0
					? page.description.trim()
					: t('bio.public.metaFallback', { username: page.username });
			meta?.setAttribute('content', description);
			return;
		}
		if (state.status === 'loading') {
			doc.title = `@${username} - thePaste.link`;
			meta?.setAttribute('content', t('bio.public.metaFallback', { username }));
			return;
		}
		if (state.status === 'notFound') {
			doc.title = `${t('bio.public.notFoundTitle')} - thePaste.link`;
			meta?.setAttribute('content', t('bio.public.notFoundBody'));
			return;
		}
		if (state.status === 'error') {
			doc.title = `${t('bio.public.errorTitle')} - thePaste.link`;
			meta?.setAttribute('content', t('bio.public.errorTitle'));
		}
	}, [state, t, i18n.resolvedLanguage, username]);

	const effectiveState: BioState =
		state.status === 'loading' || state.username === username ? state : { status: 'loading' };

	if (effectiveState.status === 'ready') {
		return (
			<section className="mx-auto w-full max-w-[46rem] pb-12 pt-0 sm:pb-16">
				<BioPreview page={effectiveState.page} />
			</section>
		);
	}

	if (effectiveState.status === 'password') {
		return (
			<PasswordGate
				title={t('passwordGate.bioTitle')}
				body={t('passwordGate.bioBody')}
				submitLabel={t('passwordGate.bioSubmit')}
				onSubmit={async (password) => {
					await unlockBio(username, password);
					setState({ status: 'loading' });
					setReloadKey((key) => key + 1);
				}}
			/>
		);
	}

	if (effectiveState.status === 'notFound') {
		return (
			<StatusSheet
				eyebrow={t('bio.public.eyebrow')}
				code="404"
				title={t('bio.public.notFoundTitle')}
				body={t('bio.public.notFoundBody')}
				action={
					<Link to="/" className={buttonClass('primary', 'md')}>
						<ArrowLeft className="size-4" aria-hidden="true" />
						{t('bio.public.backHome')}
					</Link>
				}
			/>
		);
	}

	if (effectiveState.status === 'error') {
		return (
			<StatusSheet
				eyebrow={t('bio.public.eyebrow')}
				title={t('bio.public.errorTitle')}
				body={translateApiError(t, effectiveState.errorCode, effectiveState.errorParams)}
				tone="error"
				action={
					<button
						type="button"
						onClick={() => setReloadKey((value) => value + 1)}
						className={buttonClass('primary', 'md')}
					>
						<RotateCw className="size-4" aria-hidden="true" />
						{t('bio.public.retry')}
					</button>
				}
			/>
		);
	}

	return (
		<section
			role="status"
			aria-live="polite"
			className="mx-auto w-full max-w-[46rem] pb-12 pt-0 sm:pb-16"
		>
			<div className="bio-page bio-surface-cream bio-text-ink bio-accent-berry bio-theme-minimal">
				<div className="bio-page-content mx-auto flex w-full max-w-[42rem] flex-col items-center px-5 py-12 text-center sm:px-8 sm:py-16">
					<div className="bio-avatar" aria-hidden="true">
						<RotateCw className="size-8 motion-safe:animate-spin" />
					</div>
					<p className="bio-eyebrow mt-6">@{username}</p>
					<p className="mt-4 font-mono text-sm text-muted">{t('bio.public.loading')}</p>
				</div>
			</div>
		</section>
	);
}
