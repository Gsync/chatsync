import { and, asc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { db } from '$lib/server/db';
import { conversations, projects } from '$lib/server/db/schema';
import type { Project } from '$lib/types/database';

const DEFAULT_PROJECT_NAME = 'Default project';
export const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const UNIQUE_VIOLATION = '23505';

export type RenameResult =
	| { status: 'renamed'; project: Project }
	| { status: 'not_found' }
	| { status: 'name_taken' };
export type DeleteResult =
	| { status: 'deleted'; nextProjectId: string }
	| { status: 'not_found' }
	| { status: 'only_project' };

// Chats and prompts have no user of their own: their owner is their project's owner.
export function isInProjectOf(userId: string, projectId: PgColumn = conversations.projectId): SQL {
	return inArray(
		projectId,
		db.select({ id: projects.id }).from(projects).where(eq(projects.userId, userId))
	);
}

export async function listProjects(userId: string): Promise<Project[]> {
	return db.query.projects.findMany({
		where: eq(projects.userId, userId),
		orderBy: [asc(sql`lower(${projects.name})`)]
	});
}

export async function getProject(id: string, userId: string): Promise<Project | null> {
	// Postgres throws on a malformed UUID, which would be a 500 instead of a 404.
	if (!UUID.test(id)) return null;
	const project = await db.query.projects.findFirst({
		where: and(eq(projects.id, id), eq(projects.userId, userId))
	});
	return project ?? null;
}

async function getOldestProject(userId: string): Promise<Project | null> {
	const project = await db.query.projects.findFirst({
		where: eq(projects.userId, userId),
		orderBy: [asc(projects.createdAt), asc(projects.id)]
	});
	return project ?? null;
}

export async function getStartingProject(userId: string, lastProjectId?: string): Promise<Project> {
	const last = lastProjectId ? await getProject(lastProjectId, userId) : null;
	const existing = last ?? (await getOldestProject(userId));
	if (existing) return existing;

	// Two tabs can get here at once. The unique name lets only one insert through.
	await createProject(userId, DEFAULT_PROJECT_NAME);
	return (await getOldestProject(userId))!;
}

export async function createProject(userId: string, name: string): Promise<Project | null> {
	const [project] = await db
		.insert(projects)
		.values({ userId, name })
		.onConflictDoNothing()
		.returning();
	return project ?? null;
}

export function isUniqueViolation(error: unknown): boolean {
	const cause = error instanceof Error ? error.cause : null;
	return (cause as { code?: unknown } | null)?.code === UNIQUE_VIOLATION;
}

export async function renameProject(input: {
	id: string;
	userId: string;
	name: string;
}): Promise<RenameResult> {
	const { id, userId, name } = input;
	if (!(await getProject(id, userId))) return { status: 'not_found' };
	try {
		const [project] = await db
			.update(projects)
			.set({ name, updatedAt: new Date() })
			.where(and(eq(projects.id, id), eq(projects.userId, userId)))
			.returning();
		return project ? { status: 'renamed', project } : { status: 'not_found' };
	} catch (error) {
		if (isUniqueViolation(error)) return { status: 'name_taken' };
		throw error;
	}
}

export async function deleteProject(id: string, userId: string): Promise<DeleteResult> {
	return db.transaction(async (tx) => {
		// Locks all of the user's projects, so two deletes at once can't remove the last two.
		const owned = await tx
			.select({ id: projects.id, createdAt: projects.createdAt })
			.from(projects)
			.where(eq(projects.userId, userId))
			.orderBy(asc(projects.id))
			.for('update');

		if (!owned.some((project) => project.id === id)) return { status: 'not_found' };
		const [next] = owned
			.filter((project) => project.id !== id)
			.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
		if (!next) return { status: 'only_project' };

		await tx.delete(projects).where(eq(projects.id, id));
		return { status: 'deleted', nextProjectId: next.id };
	});
}
