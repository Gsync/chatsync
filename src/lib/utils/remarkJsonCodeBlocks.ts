const JSON_BLOCK_RE = /^\s*[[{]/;

function looksLikeJson(text: string): boolean {
	const trimmed = text.trim();
	if (!JSON_BLOCK_RE.test(trimmed)) return false;
	try {
		JSON.parse(trimmed);
		return true;
	} catch {
		return false;
	}
}

type MdastNode = {
	type: string;
	children?: MdastNode[];
	text?: string;
	lang?: string | null;
	meta?: string | null;
	value?: string;
};

export default function remarkJsonCodeBlocks() {
	return (tree: MdastNode) => {
		const children = tree.children;
		if (!children) return;

		for (let i = children.length - 1; i >= 0; i--) {
			const node = children[i];
			if (node.type !== 'paragraph') continue;
			if (!node.children || node.children.length !== 1) continue;
			const child = node.children[0];
			if (child.type !== 'text' || !child.value) continue;
			if (!looksLikeJson(child.value)) continue;

			children[i] = {
				type: 'code',
				lang: 'json',
				meta: null,
				value: child.value.trim()
			};
		}
	};
}
