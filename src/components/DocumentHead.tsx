import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { applyDocumentMetadata, browserSeoDocument, buildRouteMetadata } from '../lib/seo';
import { seoLanguageFromTag } from '../shared/seo';

export function DocumentHead() {
	const { t, i18n } = useTranslation();
	const location = useLocation();
	const language = seoLanguageFromTag(i18n.resolvedLanguage ?? i18n.language);
	const metadata = useMemo(
		() => buildRouteMetadata(location.pathname, t, language),
		[t, language, location.pathname],
	);

	useEffect(() => {
		// Public bio and paste pages own their document metadata once their data
		// resolves, so the generic app metadata must not overwrite them.
		if (!metadata) return;
		const doc = browserSeoDocument();
		if (!doc) return;
		applyDocumentMetadata(doc, metadata);
	}, [metadata]);

	return null;
}
