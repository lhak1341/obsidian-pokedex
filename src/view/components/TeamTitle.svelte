<script lang="ts">
	import { Notice } from "obsidian";
	import { onMount, untrack } from "svelte";

	// The open team's name, edited in place: the team's name is its note's name
	// (CONTEXT.md "Team"), so a commit renames the note. Enter or leaving the
	// field commits, Escape puts the name back, and a refused name (empty,
	// taken, a character notes can't have) goes back too, with a Notice saying
	// why. Keyed by the note's path in TeamScreen, so a rename remounts it.
	let { name, naming, onRename, onEnter }: {
		name: string;
		// A team made a moment ago: opens with its name selected, ready to type.
		naming: boolean;
		onRename: (name: string) => Promise<void>;
		// After Enter, once the name is settled.
		onEnter: () => void;
	} = $props();

	let draft = $state(untrack(() => name));
	let inputEl: HTMLInputElement | undefined;
	let entered = false;

	onMount(() => {
		if (!naming) return;
		inputEl?.focus();
		inputEl?.select();
	});

	async function commit() {
		const enter = entered;
		entered = false;
		const next = draft.trim();
		if (next !== name) {
			try {
				await onRename(next);
			} catch (error: unknown) {
				draft = name;
				new Notice(`Couldn't rename the team: ${error instanceof Error ? error.message : String(error)}.`);
				return;
			}
		} else draft = name;
		if (enter) onEnter();
	}

	function onKeydown(e: KeyboardEvent) {
		// An IME's Enter picks a candidate; it doesn't finish the name.
		if (e.isComposing) return;
		if (e.key === "Enter") {
			e.preventDefault();
			entered = true;
			inputEl?.blur();
		} else if (e.key === "Escape") {
			e.stopPropagation();
			draft = name;
			inputEl?.blur();
		}
	}
</script>

<!-- A role, as the detail screen's name has: svelte-check wants text in an h2,
and the text here is the field's value. -->
<div class="team-name" role="heading" aria-level="2">
	<input
		bind:this={inputEl}
		bind:value={draft}
		type="text"
		class="team-name-input"
		aria-label="Team name"
		title="Rename this team"
		spellcheck="false"
		onblur={() => void commit()}
		onkeydown={onKeydown}
	/>
</div>

<style>
	.team-name {
		min-width: 0;
		max-width: 100%;
		margin: 0 0 0 -7px;
	}
	/* A heading until it is pointed at or focused: the detail screen's name
	size. input.team-name-input: Obsidian's input[type] rules otherwise win. The
	heading's negative margin lines the text up with the cards under it; on the
	input it would shrink the 100% this is capped at, and cut the name. */
	.team-name input.team-name-input {
		field-sizing: content;
		min-width: 3ch;
		max-width: 100%;
		height: auto;
		padding: 1px 6px;
		border: 1px solid transparent;
		border-radius: var(--lk-radius-s);
		background: transparent;
		box-shadow: none;
		color: var(--lk-text);
		font-family: inherit;
		font-size: 1.5rem;
		font-weight: 700;
		line-height: 1.2;
		text-overflow: ellipsis;
	}
	.team-name input.team-name-input:hover {
		border-color: var(--lk-border-strong);
	}
	.team-name input.team-name-input:focus {
		border-color: var(--lk-accent);
		background: var(--lk-surface-chrome);
	}
</style>
