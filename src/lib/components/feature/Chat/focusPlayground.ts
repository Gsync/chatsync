import { tick } from 'svelte';
import { getVariableNames } from '$lib/state/chatSetup.svelte';
import { variableFieldId } from '$lib/utils/variables';

export const PLAYGROUND_ID = 'playground';

// Focusing a field on a touch screen would cover the page with the keyboard.
function findFirstField(): HTMLElement | null {
	if (matchMedia('(max-width: 767px), (pointer: coarse)').matches) return null;
	return document.getElementById(variableFieldId(getVariableNames()[0]));
}

// Waits a frame, because a closing question can take focus back.
export async function focusPlayground(): Promise<void> {
	await tick();
	requestAnimationFrame(() => {
		(findFirstField() ?? document.getElementById(PLAYGROUND_ID))?.focus();
	});
}
