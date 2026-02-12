import { createAuthClient } from 'better-auth/svelte';

export const authClient = createAuthClient();

export const { signUp, signIn, signOut, useSession } = authClient;
