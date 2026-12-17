import { useCallback, useEffect, useState } from 'react';
import type { ApiErrorParams } from '../shared/api';
import type { LinkQuotaData } from '../shared/links';
import { fetchLinkQuota, normalizeApiError } from './api';

export type LinkQuotaState =
	| { status: 'loading'; quota: null; errorCode: null; errorParams?: undefined }
	| { status: 'ready'; quota: LinkQuotaData; errorCode: null; errorParams?: undefined }
	| { status: 'error'; quota: null; errorCode: string; errorParams?: ApiErrorParams };

export function useLinkQuota() {
	const [state, setState] = useState<LinkQuotaState>({
		status: 'loading',
		quota: null,
		errorCode: null,
	});
	const [reloadKey, setReloadKey] = useState(0);

	const reload = useCallback(() => {
		setReloadKey((value) => value + 1);
	}, []);

	useEffect(() => {
		const controller = new AbortController();
		setState((previous) =>
			previous.status === 'ready'
				? previous
				: { status: 'loading', quota: null, errorCode: null },
		);

		fetchLinkQuota(controller.signal)
			.then((quota) => {
				if (controller.signal.aborted) return;
				setState({ status: 'ready', quota, errorCode: null });
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				const normalized = normalizeApiError(error);
				setState({
					status: 'error',
					quota: null,
					errorCode: normalized.code,
					errorParams: normalized.params,
				});
			});

		return () => controller.abort();
	}, [reloadKey]);

	return { state, reload };
}
