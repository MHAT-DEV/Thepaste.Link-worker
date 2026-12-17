import type { PasteContentType, PasteLanguageId } from '../../shared/pastes';
import { CodeView } from './CodeView';
import { MarkdownContent } from './MarkdownContent';

interface PasteContentProps {
	content: string;
	contentType: PasteContentType;
	syntaxLanguage: PasteLanguageId;
}

export function PasteContent({ content, contentType, syntaxLanguage }: PasteContentProps) {
	if (contentType === 'markdown') {
		return <MarkdownContent content={content} />;
	}
	return (
		<CodeView
			content={content}
			language={contentType === 'code' ? syntaxLanguage : 'plaintext'}
			lineNumbers={contentType === 'code'}
			className={contentType === 'plain' ? 'paste-plain-view' : undefined}
		/>
	);
}
