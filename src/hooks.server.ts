import { redirect, type Handle, type ServerInit } from '@sveltejs/kit';
import { auth } from '$lib/server/auth';
import { db } from '$lib/server/db';
import { user as userTable } from '$lib/server/db/schema';
import { interruptActiveRuns } from '$lib/server/services/run/store';
import { sql } from 'drizzle-orm';

// Runs once, before the first request. Nothing can still be working on these runs.
export const init: ServerInit = async () => {
	await interruptActiveRuns();
};

let hasUsers = false;

async function checkHasUsers(): Promise<boolean> {
	if (hasUsers) return true;
	const result = await db.select({ count: sql<number>`count(*)` }).from(userTable);
	if (Number(result[0].count) > 0) {
		hasUsers = true;
	}
	return hasUsers;
}

export const handle: Handle = async ({ event, resolve }) => {
	const { pathname } = event.url;

	if (pathname.startsWith('/api/auth')) {
		return resolve(event);
	}

	const sessionData = await auth.api.getSession({ headers: event.request.headers });

	if (sessionData?.user) {
		event.locals.user = {
			id: sessionData.user.id,
			name: sessionData.user.name,
			email: sessionData.user.email
		};
		event.locals.session = {
			id: sessionData.session.id,
			expiresAt: sessionData.session.expiresAt
		};

		if (pathname === '/login' || pathname === '/signup') {
			throw redirect(302, '/');
		}

		return resolve(event);
	}

	event.locals.user = null;
	event.locals.session = null;

	if (pathname === '/login' || pathname === '/signup') {
		return resolve(event);
	}

	const isApiRoute = pathname.startsWith('/api/');
	if (isApiRoute) {
		return new Response(
			JSON.stringify({ ok: false, error: { code: 'UNAUTHORIZED', message: 'Not authenticated' } }),
			{
				status: 401,
				headers: { 'content-type': 'application/json' }
			}
		);
	}

	const usersExist = await checkHasUsers();
	throw redirect(302, usersExist ? '/login' : '/signup');
};
