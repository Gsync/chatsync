import { and, eq, type SQL } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { prompts } from '$lib/server/db/schema';
import { getProject, isInProjectOf, isUniqueViolation, UUID } from '$lib/server/services/project';
import type { Prompt } from '$lib/types/database';
import type { PromptValues } from '$lib/utils/prompt';

export type SavePromptResult =
	| { status: 'saved'; prompt: Prompt }
	| { status: 'not_found' }
	| { status: 'name_taken' };

function isOwnPrompt(id: string, userId: string): SQL | undefined {
	return and(eq(prompts.id, id), isInProjectOf(userId, prompts.projectId));
}

export async function listPrompts(projectId: string, userId: string): Promise<Prompt[] | null> {
	if (!(await getProject(projectId, userId))) return null;
	return db.query.prompts.findMany({ where: eq(prompts.projectId, projectId) });
}

export async function createPrompt(input: {
	projectId: string;
	userId: string;
	values: PromptValues;
}): Promise<SavePromptResult> {
	const { projectId, userId, values } = input;
	if (!(await getProject(projectId, userId))) return { status: 'not_found' };
	const [prompt] = await db
		.insert(prompts)
		.values({ projectId, ...values })
		.onConflictDoNothing()
		.returning();
	return prompt ? { status: 'saved', prompt } : { status: 'name_taken' };
}

export async function updatePrompt(input: {
	id: string;
	userId: string;
	values: PromptValues;
}): Promise<SavePromptResult> {
	const { id, userId, values } = input;
	if (!UUID.test(id)) return { status: 'not_found' };
	try {
		const [prompt] = await db
			.update(prompts)
			.set({ ...values, updatedAt: new Date() })
			.where(isOwnPrompt(id, userId))
			.returning();
		return prompt ? { status: 'saved', prompt } : { status: 'not_found' };
	} catch (error) {
		if (isUniqueViolation(error)) return { status: 'name_taken' };
		throw error;
	}
}

export async function deletePrompt(id: string, userId: string): Promise<boolean> {
	if (!UUID.test(id)) return false;
	const deleted = await db
		.delete(prompts)
		.where(isOwnPrompt(id, userId))
		.returning({ id: prompts.id });
	return deleted.length > 0;
}
