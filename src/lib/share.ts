export const SHARE_PLATFORMS = [
	'facebook',
	'x',
	'line',
	'telegram',
	'whatsapp',
	'reddit',
	'email',
] as const;

export type SharePlatform = (typeof SHARE_PLATFORMS)[number];

export interface ShareTarget {
	platform: SharePlatform;
	href: string;
}

export interface ShareLinkInput {
	url: string;
	text: string;
	title?: string;
}

export function buildShareUrl(platform: SharePlatform, input: ShareLinkInput): string {
	const url = encodeURIComponent(input.url);
	const text = encodeURIComponent(input.text);
	const title = encodeURIComponent(input.title ?? input.text);
	switch (platform) {
		case 'facebook':
			return `https://www.facebook.com/sharer/sharer.php?u=${url}`;
		case 'x':
			return `https://twitter.com/intent/tweet?url=${url}&text=${text}`;
		case 'line':
			return `https://social-plugins.line.me/lineit/share?url=${url}&text=${text}`;
		case 'telegram':
			return `https://t.me/share/url?url=${url}&text=${text}`;
		case 'whatsapp':
			return `https://wa.me/?text=${encodeURIComponent(`${input.text} ${input.url}`)}`;
		case 'reddit':
			return `https://www.reddit.com/submit?url=${url}&title=${title}`;
		case 'email':
			return `mailto:?subject=${title}&body=${encodeURIComponent(`${input.text}\n${input.url}`)}`;
	}
}

export function buildShareTargets(input: ShareLinkInput): readonly ShareTarget[] {
	return SHARE_PLATFORMS.map((platform) => ({
		platform,
		href: buildShareUrl(platform, input),
	}));
}

export type NativeShareOutcome = 'shared' | 'cancelled' | 'unavailable' | 'failed';

export interface NativeShareNavigator {
	share?: (data: { title?: string; text?: string; url?: string }) => Promise<void>;
}

export function supportsNativeShare(nav?: NativeShareNavigator | null): boolean {
	return typeof nav?.share === 'function';
}

export async function invokeNativeShare(
	nav: NativeShareNavigator | null | undefined,
	data: { title?: string; text: string; url: string },
): Promise<NativeShareOutcome> {
	if (!nav || typeof nav.share !== 'function') return 'unavailable';
	try {
		await nav.share(data);
		return 'shared';
	} catch (error) {
		const name = typeof error === 'object' && error !== null && 'name' in error ? error.name : '';
		return name === 'AbortError' ? 'cancelled' : 'failed';
	}
}
