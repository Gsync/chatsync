<script lang="ts">
	import { signUp } from '$lib/auth-client';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';

	let name = $state('');
	let email = $state('');
	let password = $state('');
	let error = $state('');
	let loading = $state(false);

	async function handleSubmit(e: Event) {
		e.preventDefault();
		error = '';

		if (!name || !email || !password) {
			error = 'Please fill in all fields';
			return;
		}

		if (password.length < 8) {
			error = 'Password must be at least 8 characters';
			return;
		}

		loading = true;
		const result = await signUp.email({ name, email, password });
		loading = false;

		if (result.error) {
			error = result.error.message ?? 'Failed to create account';
			return;
		}

		goto(resolve('/'));
	}
</script>

<div class="flex min-h-screen items-center justify-center bg-canvas px-4">
	<div class="w-full max-w-sm">
		<div class="mb-8 text-center">
			<h1 class="text-2xl font-bold text-fg">ChatSync</h1>
		</div>

		<form onsubmit={handleSubmit} class="space-y-4">
			<div>
				<label for="name" class="mb-1 block text-sm font-medium text-fg-muted">Name</label>
				<Input id="name" type="text" bind:value={name} placeholder="Your name" />
			</div>

			<div>
				<label for="email" class="mb-1 block text-sm font-medium text-fg-muted">Email</label>
				<Input id="email" type="email" bind:value={email} placeholder="you@example.com" />
			</div>

			<div>
				<label for="password" class="mb-1 block text-sm font-medium text-fg-muted">Password</label>
				<Input
					id="password"
					type="password"
					bind:value={password}
					placeholder="Minimum 8 characters"
				/>
			</div>

			{#if error}
				<p class="text-sm text-danger-fg">{error}</p>
			{/if}

			<Button type="submit" disabled={loading} class="w-full">
				{loading ? 'Creating account...' : 'Create account'}
			</Button>
		</form>

		<p class="mt-4 text-center text-sm text-fg-subtle">
			Already have an account?
			<a href={resolve('/login')} class="text-accent-fg hover:underline">Sign in</a>
		</p>
	</div>
</div>
