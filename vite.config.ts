import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

import { sveltekit } from '@sveltejs/kit/vite';
import dotenv from 'dotenv';

dotenv.config();

export default defineConfig({
	plugins: [tailwindcss(), sveltekit()],
	server: {
		port: 3738
	},

	test: {
		expect: { requireAssertions: true },

		include: ['src/**/*.{test,spec}.{js,ts}'],
		environment: 'node'
	}
});
