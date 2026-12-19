import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Inlines the tiny pre-paint theme initializer so the head has no extra
 * render-blocking request. The public file stays the single source of truth
 * because Worker-generated redirect pages still load it by URL. The CSP hash
 * that authorizes the inline copy is guarded by test/security-headers.spec.ts.
 */
function inlineThemeInit(): Plugin {
	let root = process.cwd();
	return {
		name: 'thepaste:inline-theme-init',
		configResolved(config) {
			root = config.root;
		},
		transformIndexHtml(html) {
			const source = readFileSync(join(root, 'public', 'theme-init.js'), 'utf8').replace(/\r\n/g, '\n');
			const tag = '<script src="/theme-init.js"></script>';
			if (!html.includes(tag)) {
				throw new Error('index.html is missing the theme-init script placeholder.');
			}
			return html.replace(tag, `<script>${source}</script>`);
		},
	};
}

export default defineConfig({
	plugins: [react(), tailwindcss(), inlineThemeInit(), cloudflare({ viteEnvironment: { name: 'worker' } })],
	build: {
		// Keep fonts and other assets as files so the strict `font-src 'self'` CSP is never violated by data: URLs.
		assetsInlineLimit: 0,
		// Public client source maps stay disabled. The Worker build enables them
		// because Wrangler uploads them privately (upload_source_maps: true).
		sourcemap: false,
		rolldownOptions: {
			output: {
				// Route chunks already isolate features. These groups keep the
				// framework runtime out of the entry chunk and stop shared icons
				// from becoming dozens of sub-kilobyte requests.
				codeSplitting: {
					groups: [
						{
							name: 'i18n-resources',
							test: /src[\\/]locales[\\/]/,
							priority: 40,
						},
						{
							name: 'react-vendor',
							test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
							priority: 30,
						},
						{
							name: 'router-vendor',
							test: /node_modules[\\/]react-router[\\/]/,
							priority: 20,
						},
						{
							name: 'i18n-vendor',
							test: /node_modules[\\/](i18next|react-i18next)[\\/]/,
							priority: 20,
						},
						{
							name: 'icons-vendor',
							test: /node_modules[\\/]lucide-react[\\/]/,
							priority: 10,
						},
					],
				},
			},
		},
	},
	environments: {
		worker: {
			build: {
				sourcemap: true,
			},
		},
	},
});
