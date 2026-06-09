import { describe, it, expect } from 'vitest';
import { extractJson } from './extractJson';

describe('extractJson', () => {
	it('parses a plain JSON object', () => {
		const result = extractJson('{"foo": 1}');
		expect(result).toEqual({ foo: 1 });
	});

	it('parses JSON embedded in prose', () => {
		const result = extractJson('Here is the result: {"score": 5, "note": "good"}');
		expect(result).toEqual({ score: 5, note: 'good' });
	});

	it('handles nested objects', () => {
		const input = '{"a": {"b": {"c": 3}}}';
		expect(extractJson(input)).toEqual({ a: { b: { c: 3 } } });
	});

	it('handles braces inside string values', () => {
		const input = '{"text": "use {} syntax", "val": 1}';
		expect(extractJson(input)).toEqual({ text: 'use {} syntax', val: 1 });
	});

	it('returns null for unterminated JSON', () => {
		expect(extractJson('{"foo": 1')).toBeNull();
	});

	it('returns null for text with no JSON object', () => {
		expect(extractJson('no json here')).toBeNull();
	});

	it('returns null for empty string', () => {
		expect(extractJson('')).toBeNull();
	});

	it('skips invalid JSON and finds the next valid block', () => {
		const input = '{bad json} {"ok": true}';
		expect(extractJson(input)).toEqual({ ok: true });
	});

	it('handles escaped quotes inside strings', () => {
		const input = '{"msg": "say \\"hello\\""}';
		expect(extractJson(input)).toEqual({ msg: 'say "hello"' });
	});
});
