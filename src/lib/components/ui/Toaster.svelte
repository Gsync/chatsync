<script lang="ts">
	import { Toaster } from 'svelte-sonner';
</script>

<!-- Sonner's own styles are unlayered, so token classes need `!` to win. -->
<Toaster
	theme="dark"
	position="bottom-right"
	toastOptions={{
		classes: {
			toast: 'border-line!',
			success: 'bg-accent-surface! text-accent-fg!',
			error: 'bg-danger-surface! text-danger-fg!'
		}
	}}
/>
