import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [react(), tailwindcss(), cloudflare({ viteEnvironment: { name: 'worker' } })],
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
