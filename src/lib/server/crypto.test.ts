import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('$env/dynamic/private', () => ({
	env: { AUTH_SECRET: 'test-secret-key-for-hkdf-derivation' }
}));

import { encrypt, decrypt } from './crypto';

beforeEach(() => {
	vi.restoreAllMocks();
});

describe('encrypt', () => {
	it('returns base64 ciphertext and iv strings', async () => {
		const result = await encrypt('hello');
		expect(typeof result.ciphertext).toBe('string');
		expect(typeof result.iv).toBe('string');
		expect(result.ciphertext.length).toBeGreaterThan(0);
		expect(result.iv.length).toBeGreaterThan(0);
		// Verify base64 encoding
		expect(() => Buffer.from(result.ciphertext, 'base64')).not.toThrow();
		expect(() => Buffer.from(result.iv, 'base64')).not.toThrow();
	});

	it('produces different ciphertexts for same plaintext (random IV)', async () => {
		const a = await encrypt('same text');
		const b = await encrypt('same text');
		expect(a.ciphertext).not.toBe(b.ciphertext);
		expect(a.iv).not.toBe(b.iv);
	});
});

describe('encrypt → decrypt round-trip', () => {
	it('preserves plaintext', async () => {
		const { ciphertext, iv } = await encrypt('hello world');
		const result = await decrypt(ciphertext, iv);
		expect(result).toBe('hello world');
	});

	it('preserves unicode text', async () => {
		const text = '你好世界 🌍 café';
		const { ciphertext, iv } = await encrypt(text);
		expect(await decrypt(ciphertext, iv)).toBe(text);
	});

	it('preserves empty string', async () => {
		const { ciphertext, iv } = await encrypt('');
		expect(await decrypt(ciphertext, iv)).toBe('');
	});
});

describe('decrypt failure cases', () => {
	it('throws with wrong IV', async () => {
		const { ciphertext } = await encrypt('secret');
		const wrongIv = Buffer.from('000000000000', 'utf8').toString('base64');
		await expect(decrypt(ciphertext, wrongIv)).rejects.toThrow();
	});

	it('throws with tampered ciphertext', async () => {
		const { ciphertext, iv } = await encrypt('secret');
		const buf = Buffer.from(ciphertext, 'base64');
		buf[0] ^= 0xff;
		const tampered = buf.toString('base64');
		await expect(decrypt(tampered, iv)).rejects.toThrow();
	});

	it('throws with truncated ciphertext', async () => {
		const { ciphertext, iv } = await encrypt('secret');
		const truncated = ciphertext.slice(0, 4);
		await expect(decrypt(truncated, iv)).rejects.toThrow();
	});
});
