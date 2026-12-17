/**
 * Temporary legacy routes retained for compatibility during the migration to
 * thePaste.link. Remove them after the compatibility window documented in
 * docs/ROUTING.md.
 */
export function handleLegacyRoute(url: URL): Response | null {
	switch (url.pathname) {
		case '/message':
			return new Response('Hello, World!', {
				headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
			});
		case '/random':
			return new Response(crypto.randomUUID(), {
				headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
			});
		default:
			return null;
	}
}
