import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';

export function DocumentHead() {
	const { t, i18n } = useTranslation();
	const location = useLocation();

	useEffect(() => {
		// Public bio and paste pages own their document metadata once their data
		// resolves, so the generic app title must not overwrite them.
		if (/^\/u\/[^/]+\/?$/.test(location.pathname)) return;
		if (/^\/p\/[^/]+\/?$/.test(location.pathname)) return;
		document.title = t('meta.title');
		const description = document.querySelector('meta[name="description"]');
		description?.setAttribute('content', t('meta.description'));
	}, [t, i18n.resolvedLanguage, location.pathname]);

	return null;
}
