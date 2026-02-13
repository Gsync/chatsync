import { hkdf, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { env } from '$env/dynamic/private';

const SALT = 'chatsync-api-key-encryption';
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

let derivedKey: Buffer | null = null;

function getDerivedKey(): Promise<Buffer> {
	if (derivedKey) return Promise.resolve(derivedKey);

	return new Promise((resolve, reject) => {
		hkdf('sha256', env.AUTH_SECRET!, Buffer.from(SALT, 'utf8'), Buffer.alloc(0), 32, (err, key) => {
			if (err) return reject(err);
			derivedKey = Buffer.from(key);
			resolve(derivedKey);
		});
	});
}

export async function encrypt(plaintext: string): Promise<{ ciphertext: string; iv: string }> {
	const key = await getDerivedKey();
	const iv = randomBytes(IV_LENGTH);
	const cipher = createCipheriv(ALGORITHM, key, iv);

	const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
	const tag = cipher.getAuthTag();

	return {
		ciphertext: Buffer.concat([encrypted, tag]).toString('base64'),
		iv: iv.toString('base64')
	};
}

export async function decrypt(ciphertext: string, iv: string): Promise<string> {
	const key = await getDerivedKey();
	const data = Buffer.from(ciphertext, 'base64');
	const ivBuf = Buffer.from(iv, 'base64');

	const tag = data.subarray(data.length - TAG_LENGTH);
	const encrypted = data.subarray(0, data.length - TAG_LENGTH);

	const decipher = createDecipheriv(ALGORITHM, key, ivBuf);
	decipher.setAuthTag(tag);

	return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}
