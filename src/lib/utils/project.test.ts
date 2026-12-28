import { expect, it } from 'vitest';
import { getDeleteMessage } from './project';

it.each([
	[12, 3, 0, '"Bot", its 12 chats and its 3 prompts'],
	[1, 1, 0, '"Bot", its 1 chat and its 1 prompt'],
	[12, null, 0, '"Bot", its 12 chats and any saved prompts'],
	[12, 0, 0, '"Bot" and its 12 chats'],
	[0, 3, 0, '"Bot" and its 3 prompts'],
	[0, null, 0, '"Bot" and any saved prompts'],
	[0, 0, 0, '"Bot"'],
	[2, 3, 2, '"Bot", its 2 chats, its 3 prompts and its 2 datasets'],
	[0, 0, 1, '"Bot" and its 1 dataset'],
	[0, 0, null, '"Bot" and any datasets']
])(
	'with %s chats, %s prompts and %s datasets, names %s',
	(chatCount, promptCount, datasetCount, subject) => {
		const counts = { chatCount, promptCount, datasetCount, runCount: 0 };
		expect(getDeleteMessage({ name: 'Bot', ...counts, hasActiveRun: false })).toBe(
			`${subject} will be permanently deleted. This can't be undone.`
		);
	}
);

it.each([
	[3, false, '"Bot" and its 3 runs will be permanently deleted. This can\'t be undone.'],
	[null, false, '"Bot" and any runs will be permanently deleted. This can\'t be undone.'],
	[
		1,
		true,
		'"Bot" and its 1 run will be permanently deleted. Its active run will stop. This can\'t be undone.'
	]
])('with %s runs (one active: %s), says %s', (runCount, hasActiveRun, message) => {
	const counts = { chatCount: 0, promptCount: 0, datasetCount: 0, runCount };
	expect(getDeleteMessage({ name: 'Bot', ...counts, hasActiveRun })).toBe(message);
});
