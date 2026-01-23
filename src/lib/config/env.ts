export const env = {
	// Public variables (exposed to browser via VITE_ prefix)
	apiUrl: import.meta.env.VITE_API_URL || 'http://localhost:3000',
	enableDebug: import.meta.env.VITE_ENABLE_DEBUG === 'true',

	// Add more environment variables here as needed
} as const;
