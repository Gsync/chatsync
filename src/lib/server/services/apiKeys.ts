import { db } from '$lib/server/db';
import { apiKeys } from '$lib/server/db/schema';
import { eq, and } from 'drizzle-orm';
import { encrypt, decrypt } from '$lib/server/crypto';

export async function listUserApiKeys(userId: string) {
	const rows = await db
		.select({
			id: apiKeys.id,
			provider: apiKeys.provider,
			last4: apiKeys.last4,
			createdAt: apiKeys.createdAt
		})
		.from(apiKeys)
		.where(eq(apiKeys.userId, userId));

	return rows;
}

export async function upsertApiKey(userId: string, provider: string, plainKey: string) {
	const { ciphertext, iv } = await encrypt(plainKey);
	const last4 = plainKey.slice(-4);

	const [row] = await db.transaction(async (tx) => {
		await tx
			.delete(apiKeys)
			.where(and(eq(apiKeys.userId, userId), eq(apiKeys.provider, provider)));

		return tx
			.insert(apiKeys)
			.values({ userId, provider, encryptedKey: ciphertext, iv, last4 })
			.returning({
				id: apiKeys.id,
				provider: apiKeys.provider,
				last4: apiKeys.last4,
				createdAt: apiKeys.createdAt
			});
	});

	return row;
}

export async function deleteApiKey(userId: string, provider: string): Promise<boolean> {
	const result = await db
		.delete(apiKeys)
		.where(and(eq(apiKeys.userId, userId), eq(apiKeys.provider, provider)))
		.returning({ id: apiKeys.id });

	return result.length > 0;
}

export async function getDecryptedKey(userId: string, provider: string): Promise<string | null> {
	const row = await db.query.apiKeys.findFirst({
		where: and(eq(apiKeys.userId, userId), eq(apiKeys.provider, provider))
	});

	if (!row) return null;
	return decrypt(row.encryptedKey, row.iv);
}
