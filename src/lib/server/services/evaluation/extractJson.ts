/**
 * Find the first balanced {...} block in text and parse it as JSON.
 * Returns null if no valid JSON object is found.
 */
export function extractJson(text: string): unknown {
	let depth = 0;
	let inString = false;
	let escaping = false;
	let start = -1;

	for (let i = 0; i < text.length; i++) {
		const c = text[i];

		if (escaping) {
			escaping = false;
			continue;
		}

		if (c === '\\' && inString) {
			escaping = true;
			continue;
		}

		if (c === '"') {
			inString = !inString;
			continue;
		}

		if (inString) continue;

		if (c === '{') {
			if (depth === 0) start = i;
			depth++;
		} else if (c === '}') {
			depth--;
			if (depth === 0 && start !== -1) {
				try {
					return JSON.parse(text.slice(start, i + 1));
				} catch {
					start = -1;
				}
			}
		}
	}

	return null;
}
