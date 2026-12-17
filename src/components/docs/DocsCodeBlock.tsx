import { useTranslation } from 'react-i18next';
import { isPasteLanguage } from '../../lib/paste';
import { buttonClass } from '../../lib/ui';
import type { PasteLanguageId } from '../../shared/pastes';
import { CopyButton } from '../links/CopyButton';
import { CodeView } from '../pastes/CodeView';

const LANGUAGE_ALIASES: Record<string, PasteLanguageId> = {
	js: 'javascript',
	ts: 'typescript',
	sh: 'bash',
	shell: 'bash',
	zsh: 'bash',
	py: 'python',
	md: 'markdown',
	markdown: 'markdown',
	yml: 'yaml',
	htm: 'html',
	cs: 'csharp',
	c: 'cpp',
	cxx: 'cpp',
};

export function resolveDocsCodeLanguage(info: string): PasteLanguageId {
	const normalized = info.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
	if (isPasteLanguage(normalized)) return normalized;
	return LANGUAGE_ALIASES[normalized] ?? 'plaintext';
}

export function DocsCodeBlock({ code, languageInfo }: { code: string; languageInfo: string }) {
	const { t } = useTranslation();
	const language = resolveDocsCodeLanguage(languageInfo);
	const label = language === 'plaintext' ? t('docs.code.plaintext') : language;
	const content = code.replace(/\n$/, '');

	return (
		<div className="docs-code-block" data-language={language}>
			<div className="docs-code-header">
				<span className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-muted">
					{label}
				</span>
				<CopyButton
					value={content}
					label={t('docs.code.copy')}
					copiedLabel={t('docs.code.copied')}
					errorLabel={t('docs.code.copyError')}
					className={buttonClass('secondary', 'sm', 'min-h-8 px-2.5')}
				/>
			</div>
			<CodeView content={content} language={language} lineNumbers={false} className="docs-code-view" />
		</div>
	);
}
