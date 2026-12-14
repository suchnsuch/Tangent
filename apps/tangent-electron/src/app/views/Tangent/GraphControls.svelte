<script lang="ts">
import type GraphViewState from 'app/model/GraphViewState'
import DocumentationLink from 'app/utils/DocumentationLink.svelte'
import { highlightColorNames, highlightColorVariable } from 'common/highlightColors'
import type { GraphGroupDefinition } from 'common/settings/GraphLensSettings'
import SvgIcon from 'app/views/smart-icons/SVGIcon.svelte'

let {
	graphState,
} : {
	/** The graph to control. It's read once, so key the controls by it if it can change. */
	graphState: GraphViewState
} = $props()

// svelte-ignore state_referenced_locally
const { options, scopeError, groupErrors } = graphState
const { scope, showTags, showUnresolved, orphans, groups } = options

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
