import { redirect } from '@sveltejs/kit';
import { getStartingProject } from '$lib/server/services/project';
import { LAST_PROJECT_COOKIE } from '$lib/utils/project';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, cookies }) => {
	const project = await getStartingProject(locals.user!.id, cookies.get(LAST_PROJECT_COOKIE));
	redirect(302, `/projects/${project.id}/settings`);
};
