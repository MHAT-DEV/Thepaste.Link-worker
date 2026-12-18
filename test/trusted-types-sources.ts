import bioEditor from '../src/components/bio/BioEditor.tsx?raw';
import bioPreview from '../src/components/bio/BioPreview.tsx?raw';
import docsMarkdown from '../src/components/docs/DocsMarkdown.tsx?raw';
import markdownContent from '../src/components/pastes/MarkdownContent.tsx?raw';
import pasteContent from '../src/components/pastes/PasteContent.tsx?raw';

/**
 * Source text for the Trusted Types regression check. These are the renderers
 * and editors that handle user-controlled Markdown or rich profile content.
 */
export const TRUSTED_TYPES_SOURCES: Readonly<Record<string, string>> = {
	'BioEditor.tsx': bioEditor,
	'BioPreview.tsx': bioPreview,
	'DocsMarkdown.tsx': docsMarkdown,
	'MarkdownContent.tsx': markdownContent,
	'PasteContent.tsx': pasteContent,
};
