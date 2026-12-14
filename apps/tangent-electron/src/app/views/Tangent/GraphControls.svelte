<script lang="ts">
import { getContext } from 'svelte'
import type { Workspace } from 'app/model'
import { CommandAction as command } from 'app/model/commands'
import { createCommandHandler } from 'app/model/commands/Command'
import type { GraphCommandContext } from 'app/model/commands/GraphCommand'
import type GraphViewState from 'app/model/GraphViewState'
import DocumentationLink from 'app/utils/DocumentationLink.svelte'
import { highlightColorNames, highlightColorVariable } from 'common/highlightColors'
import type { GraphGroupDefinition } from 'common/settings/GraphLensSettings'
import SvgIcon from 'app/views/smart-icons/SVGIcon.svelte'

const workspace = getContext('workspace') as Workspace

let {
	graphState,
} : {
	/** The graph to control. It's read once, so key the controls by it if it can change. */
	graphState: GraphViewState
} = $props()

const searchCommandHandler = createCommandHandler([workspace.commands.searchGraph], {
	restrictForInput: false,
	buildContext: (context: GraphCommandContext) => { context.graph = graphState }
})

// svelte-ignore state_referenced_locally
const { layoutState, options, scopeError, groupErrors, searchPosition, filtersOpen } = graphState
const { organizing } = layoutState
const { search, scope, showTags, showUnresolved, orphans, groups } = options

function updateGroup(index: number, change: Partial<GraphGroupDefinition>) {
	groups.set($groups.map((group, i) => i === index ? { ...group, ...change } : group))
}

function addGroup() {
	groups.set([...$groups, {
		query: '',
		color: highlightColorNames[$groups.length % highlightColorNames.length]
	}])
}

function removeGroup(index: number) {
	groups.set($groups.filter((_, i) => i !== index))
}

function onSearchKeydown(event: KeyboardEvent) {
	// Search Graph's shortcut closes the panel again, even while typing
	if (searchCommandHandler(event)) return
	// So does Escape, keeping the search rather than clearing it, and without also leaving the graph
	if (event.key === 'Escape') {
		filtersOpen.set(false)
		event.preventDefault()
		event.stopPropagation()
		return
	}
	// Enter goes to the next match, Shift+Enter to the previous one
	if (event.key !== 'Enter') return
	graphState.stepSearch(event.shiftKey ? -1 : 1)
	event.preventDefault()
}

// The panel opens with the search field ready to type in, whether from its button or Search Graph.
// The pop-up moves itself into place after this runs, which would drop focus, so wait a frame.
function focusOnOpen(input: HTMLInputElement) {
	const frame = requestAnimationFrame(() => {
		input.focus()
		input.select()
	})
	return {
		destroy() {
			cancelAnimationFrame(frame)
		}
	}
}

</script>

{#snippet queryError(message: string)}
	<div class="error">{message}</div>
	<div class="moreHelp">
		See Queries in the documentation for more
		<DocumentationLink pageName="Queries" />
	</div>
{/snippet}

<div class="GraphControls">
	<h1>Graph Filters</h1>

	<label class="field">
		<span class="searchLabel">
			Search
			{#if $search.trim() && $searchPosition}
				<span class="matches">
					{#if $searchPosition.count === 0}
						No matches
					{:else if $searchPosition.index < 0}
						{$searchPosition.count} {$searchPosition.count === 1 ? 'match' : 'matches'} · Enter to go
					{:else}
						{$searchPosition.index + 1} of {$searchPosition.count}
					{/if}
				</span>
			{/if}
		</span>
		<input type="search"
			bind:value={$search}
			placeholder="Note name, or path with /"
			onkeydown={onSearchKeydown}
			use:focusOnOpen
		/>
	</label>
	<label class="field">
		<span>Scope</span>
		<input type="text" bind:value={$scope} placeholder="A query, e.g. Notes in [[Projects]]" />
	</label>
	{#if $scopeError}
		{@render queryError($scopeError)}
	{/if}

	<label class="check">
		<input type="checkbox" bind:checked={$showTags} />
		<span>Tags</span>
	</label>
	<label class="check">
		<input type="checkbox" bind:checked={$showUnresolved} />
		<span>Unresolved links</span>
	</label>
	<label class="field">
		<span>Orphans</span>
		<select bind:value={$orphans}>
			<option value="show">Show</option>
			<option value="hide">Hide</option>
			<option value="only">Only orphans</option>
		</select>
	</label>

	<h2>Groups</h2>
	{#each $groups as group, index}
		<div class="group">
			<div class="groupQuery">
				<input type="text"
					value={group.query}
					placeholder="A query, e.g. Notes with #work"
					onchange={e => updateGroup(index, { query: e.currentTarget.value })}
				/>
				<button class="subtle" aria-label="Remove Group" onclick={() => removeGroup(index)}>
					<SvgIcon ref="close.svg#close" size="16" />
				</button>
			</div>
			{#if $groupErrors[index]}
				{@render queryError($groupErrors[index])}
			{/if}
			<div class="swatches">
				{#each highlightColorNames as color}
					<button
						class="swatch"
						class:current={group.color === color}
						aria-label={color}
						style:--swatchColor={highlightColorVariable(color)}
						onclick={() => updateGroup(index, { color })}
					></button>
				{/each}
			</div>
		</div>
	{/each}
	<button class="subtle" onclick={addGroup}>Add Group</button>

	<h2>Layout</h2>
	<button class="subtle" disabled={$organizing} use:command={{
		command: workspace.commands.reorganizeGraph,
		context: { graph: graphState }
	}}>
		{$organizing ? 'Organizing…' : 'Reorganize Graph…'}
	</button>
</div>

<style lang="scss">
.GraphControls {
	width: 18em;
	padding: .75em;

	display: flex;
	flex-direction: column;
	gap: .5em;

	h1 {
		margin: 0;
		font-size: 1.1em;
	}

	h2 {
		margin: .5em 0 0;
		font-size: 1em;
	}
}

.field {
	display: flex;
	flex-direction: column;
	gap: .2em;

	span {
		color: var(--deemphasizedTextColor);
		font-size: 90%;
	}
}

.searchLabel {
	display: flex;
	justify-content: space-between;

	.matches {
		font-size: 100%;
	}
}

.check {
	display: flex;
	align-items: center;
	gap: .5em;
}

.error {
	color: var(--warningTextColor);
	font-size: 90%;
}

.moreHelp {
	color: var(--deemphasizedTextColor);
	font-size: 90%;
}

.group {
	display: flex;
	flex-direction: column;
	gap: .3em;
}

.groupQuery {
	display: flex;
	align-items: center;
	gap: .4em;

	input {
		flex-grow: 1;
		min-width: 0;
	}
}

.swatches {
	display: flex;
	gap: .3em;
}

.swatch {
	width: 1.2em;
	height: 1.2em;
	padding: 0;
	border-radius: 50%;
	border: 2px solid transparent;
	background: var(--swatchColor);

	&.current {
		border-color: var(--textColor);
	}
}
</style>
