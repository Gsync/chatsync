import { expect, it } from 'vitest';
import { getDeleteMessage } from './project';

it.each([
	[12, 3, '"Bot", its 12 chats and its 3 prompts'],
	[1, 1, '"Bot", its 1 chat and its 1 prompt'],
	[12, null, '"Bot", its 12 chats and any saved prompts'],
	[12, 0, '"Bot" and its 12 chats'],
	[0, 3, '"Bot" and its 3 prompts'],
	[0, null, '"Bot" and any saved prompts'],
	[0, 0, '"Bot"']
])('with %s chats and %s prompts, names %s', (chatCount, promptCount, subject) => {
	expect(getDeleteMessage({ name: 'Bot', chatCount, promptCount })).toBe(
		`${subject} will be permanently deleted. This can't be undone.`
	);
});
