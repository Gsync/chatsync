import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { db } from './db';
import * as schema from './db/schema';

if (!process.env.AUTH_SECRET) {
	throw new Error('AUTH_SECRET environment variable is required');
}

export const auth = betterAuth({
	database: drizzleAdapter(db, {
		provider: 'pg',
		schema
	}),
	baseURL: process.env.BETTER_AUTH_BASE_URL ?? 'http://localhost:5173',
	secret: process.env.AUTH_SECRET,
	emailAndPassword: {
		enabled: true,
		minPasswordLength: 8
	},
	session: {
		expiresIn: 60 * 60 * 24 * 30 // 30 days
	}
});
