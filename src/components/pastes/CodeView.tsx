import { useMemo } from 'react';
import { highlightCode, type HighlightTokenType } from '../../lib/paste';
import type { PasteLanguageId } from '../../shared/pastes';

const TOKEN_CLASS: Record<HighlightTokenType, string> = {
	plain: 'paste-token-plain',
	comment: 'paste-token-comment',
	string: 'paste-token-string',
	number: 'paste-token-number',
	keyword: 'paste-token-keyword',
	type: 'paste-token-type',
	function: 'paste-token-function',
	operator: 'paste-token-operator',
	punctuation: 'paste-token-punctuation',
};

interface CodeViewProps {
	content: string;
	language: PasteLanguageId;
	lineNumbers?: boolean;
	className?: string;
}

/**
 * Renders pasted code as React text nodes with token spans. Tokens never
 * contain HTML, so pasted scripts cannot escape into markup.
 */
export function CodeView({
	content,
	language,
	lineNumbers = true,
	className,
}: CodeViewProps) {
	const lines = useMemo(() => highlightCode(content, language), [content, language]);

	return (
		<pre
			tabIndex={0}
			className={`paste-code-view ${className ?? ''}`}
			aria-label={language}
		>
			<code>
				{lines.map((line, lineIndex) => (
					<span key={lineIndex} className="paste-code-line">
						{lineNumbers ? (
							<span className="paste-line-number" aria-hidden="true">
								{lineIndex + 1}
							</span>
						) : null}
						<span className="paste-line-content">
							{line.tokens.length > 0
								? line.tokens.map((token, tokenIndex) => (
										<span
											key={tokenIndex}
											className={TOKEN_CLASS[token.type]}
										>
											{token.text}
										</span>
									))
								: '\n'}
						</span>
					</span>
				))}
			</code>
		</pre>
	);
}
