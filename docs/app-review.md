# ChatSync review findings

Reviewed December 21, 2026. The initial review used static code inspection without a browser walkthrough or runtime reproduction. Eleven findings remain open. Rankings reflect estimated impact and likelihood.

## Intentional behavior

**#2 — Only complete comparisons are saved.** Every selected model must finish successfully for a turn to qualify as a comparison. If a model fails or the user stops the turn, the entire turn stays out of saved history. Preserve this rule when addressing #3 and #4. See [sendMessage](../src/lib/state/chatStore.svelte.ts#L295).

## P0 — Critical

1. **Resolved — Message ownership checks.** The [response saving](<../src/routes/api/conversations/[id]/messages/[messageId]/responses/+server.ts#L29>) and [evaluation history](<../src/routes/api/conversations/[id]/messages/[messageId]/evaluations/+server.ts#L20>) routes now return 404 if the requested message is missing or belongs to another conversation. [Regression tests](../src/routes/api/conversations/conversations.test.ts#L241) cover both routes.

## P1 — High

3. **Switching conversations during a save can mix turns.** The store checks the active turn before persistence begins, then reads the current conversation, model selections and messages again after asynchronous writes. A switch or new send can change those values mid-save. See [persistence](../src/lib/state/chatStore.svelte.ts#L296).
4. **Evaluations can appear on the wrong turn.** The UI pairs visible prompts with saved IDs by position. A failed or stopped turn can remain visible without a saved ID, shifting later evaluations onto earlier prompts. See [turn mapping](../src/lib/components/feature/Chat/ChatPane.svelte#L69) and [saved IDs](../src/lib/state/chatStore.svelte.ts#L326).
5. **Sending is enabled before models are ready.** The input accepts a prompt when no models are selected. The store clears the input, skips both panes and can save a prompt without any answer. See [input validation](../src/lib/components/feature/Chat/InputArea.svelte#L15) and [pane dispatch](../src/lib/state/chatStore.svelte.ts#L271).
6. **Provider errors can enter model context.** The store adds error text as an assistant reply and reuses the message list on the next send. A model may treat an error as a previous answer. See [error handling](../src/lib/state/chatStore.svelte.ts#L75) and [history reuse](../src/lib/state/chatStore.svelte.ts#L275).

## P2 — Medium

7. **Conversation reads issue one extra query per turn.** A 100-turn conversation adds 100 sequential evaluation queries. Both message and response saves also load the full conversation for ownership checks. See [evaluation loading](../src/lib/server/services/conversation.ts#L42) and [message saving](<../src/routes/api/conversations/[id]/messages/+server.ts#L9>).
8. **Partial saves can leave incomplete history.** Conversation creation, prompt saving and response saving happen separately. The server also validates and inserts responses one at a time, so a later failure can leave earlier inserts in place. See [save sequence](../src/lib/state/chatStore.svelte.ts#L298) and [response loop](<../src/routes/api/conversations/[id]/messages/[messageId]/responses/+server.ts#L41>).
9. **A reply can appear under the wrong model.** When a model ID is missing from a turn, the loader falls back to the response at that pane position. In incomplete history this can display another model's answer. See [response matching](../src/lib/state/chatStore.svelte.ts#L518).
10. **Older conversation loads can override newer selections.** A slow request can finish after a more recent selection, stop its streams and replace the visible conversation. See [loadConversation](../src/lib/state/chatStore.svelte.ts#L442).

## P3 — Maintainability

11. **Two chat state implementations overlap.** The [main page](../src/routes/+page.svelte#L5) uses [chatStore.svelte.ts](../src/lib/state/chatStore.svelte.ts), while [AGENTS.md](../AGENTS.md) describes [chat.svelte.ts](../src/lib/state/chat.svelte.ts) as primary. This makes it easy to change the wrong implementation.
12. **The active chat store coordinates many responsibilities.** Model selection, streaming, persistence, history loading, error handling and evaluation coordination share [one module](../src/lib/state/chatStore.svelte.ts), making their interactions harder to reason about.
13. **Regression coverage is limited.** The [chat store tests](../src/lib/state/chatStore.test.ts) focus on interrupted streams. They leave gaps around persistence races, partial failures and evaluation alignment.

## Recommended order of work

Address save races and evaluation alignment first. Follow with submission checks and error handling, then database performance and state cleanup.
