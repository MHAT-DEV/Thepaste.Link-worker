import { Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function buildPasteDownloadFilename(title: string, id: string): string {
	const compact = title
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9\u0E00-\u0E7F]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 48);
	return `${compact.length > 0 ? compact : `paste-${id}`}.txt`;
}

export function triggerTextDownload(filename: string, content: string): boolean {
	const scope = globalThis as unknown as {
		Blob?: new (parts: string[], options?: { type?: string }) => object;
		URL?: {
			createObjectURL?(blob: object): string;
			revokeObjectURL?(url: string): void;
		};
		document?: {
			createElement(tag: string): {
				href: string;
				download: string;
				click(): void;
			};
		};
	};
	if (!scope.Blob || !scope.URL?.createObjectURL || !scope.document) return false;
	try {
		const blob = new scope.Blob([content], { type: 'text/plain;charset=utf-8' });
		const url = scope.URL.createObjectURL(blob);
		const anchor = scope.document.createElement('a');
		anchor.href = url;
		anchor.download = filename;
		anchor.click();
		scope.URL.revokeObjectURL?.(url);
		return true;
	} catch {
		return false;
	}
}

interface PasteDownloadButtonProps {
	filename: string;
	content: string;
	className?: string;
}

export function PasteDownloadButton({ filename, content, className }: PasteDownloadButtonProps) {
	const { t } = useTranslation();
	return (
		<button
			type="button"
			onClick={() => triggerTextDownload(filename, content)}
			className={
				className ??
				'inline-flex min-h-10 items-center justify-center gap-2 rounded-control border border-line bg-surface px-3 py-1.5 text-sm font-semibold text-ink transition-colors hover:bg-surface-2'
			}
		>
			<Download className="size-4" strokeWidth={1.75} aria-hidden="true" />
			{t('pastes.viewer.download')}
		</button>
	);
}
