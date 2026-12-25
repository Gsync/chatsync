import { toast } from 'svelte-sonner';

export function showToast(text: string, type: 'success' | 'error'): void {
	toast[type](text, { duration: type === 'success' ? 3000 : 5000 });
}
