import { redirect } from '@sveltejs/kit';
import { listConversations } from '$lib/server/services/conversation';
import { listProjects } from '$lib/server/services/project';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ params, locals, depends }) => {
	depends('app:projects');
	const userId = locals.user!.id;

	const projects = await listProjects(userId);
	const project = projects.find(({ id }) => id === params.projectId);
	const conversations = project ? await listConversations(project.id, userId) : null;
	if (!project || !conversations) redirect(302, '/');

	return { project, projects, conversations };
};
