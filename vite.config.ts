import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [react(), tailwindcss(), cloudflare({ viteEnvironment: { name: 'worker' } })],
	build: {
		// Keep fonts and other assets as files so the strict `font-src 'self'` CSP is never violated by data: URLs.
		assetsInlineLimit: 0,
	},
	environments: {
		worker: {
			build: {
				sourcemap: true,
			},
		},
	},
});
