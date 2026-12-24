<script lang="ts">
import type { Placement } from '@popperjs/core'
import { getContext, onDestroy, onMount, tick } from 'svelte'

import type { Workspace } from 'app/model'
import type GraphViewState from 'app/model/GraphViewState'
import PopUpButton from 'app/utils/PopUpButton.svelte'
import { shortcutsDisplayString } from 'app/utils/shortcuts'
import SvgIcon from 'app/views/smart-icons/SVGIcon.svelte'
import { isGraphFilterActive } from 'common/graph/filterGraph'
import GraphControls from './GraphControls.svelte'

const workspace = getContext('workspace') as Workspace

let {
	graphState,
	placement = 'bottom-end',
	settleTime = 0,
} : {
	/** The graph to filter. It's read once, so key the button by it if it can change. */
	graphState: GraphViewState
	placement?: Placement
	/** How long the button takes to slide into place once it's added, in milliseconds */
	settleTime?: number
} = $props()

// svelte-ignore state_referenced_locally
const { options, filtersOpen } = graphState
const { showTags, showUnresolved, orphans, scope, search } = options

let active = $derived(isGraphFilterActive({
	showTags: $showTags,
	showUnresolved: $showUnresolved,
	orphans: $orphans,
	scope: $scope,
	search: $search
}))

// Search Graph may have shown a pane's settings, and this button with them, to open the panel. The
// settings only stay for pop-ups that open once they're in place, so wait for that.
let ready = $state(false)
let popUp: PopUpButton = null
onMount(() => {
	tick().then(() => ready = true)
	const timeout = setTimeout(() => popUp?.updatePosition(), settleTime)
	return () => clearTimeout(timeout)
})

// The panel only exists while its button does, so it closes with it
onDestroy(() => filtersOpen.set(false))

</script>

<PopUpButton name="Graph Filters"
	bind:this={popUp}
	bind:showMenu={() => ready && $filtersOpen, open => filtersOpen.set(open)}
	buttonClass="subtle arrowNavigate"
	{placement}
	menuMode="low-profile"
	tooltip={{
		tooltip: 'Search, filter and color the notes shown in the graph.',
		// The panel toggles itself rather than running Search Graph, but shares its shortcut
		shortcut: shortcutsDisplayString(workspace.commands.searchGraph.shortcuts)
	}}
>
	{#snippet button()}
		<span class:active>
			<SvgIcon ref="filter.svg#filter" />
		</span>
	{/snippet}
	{#snippet menu()}
		<GraphControls {graphState} />
	{/snippet}
</PopUpButton>

<style lang="scss">
span {
	position: relative;
	display: flex;

	// A dot while the filters hide notes, so a filter set long ago doesn't go unnoticed
	&.active::after {
		content: '';
		position: absolute;
		top: 0;
		right: 0;
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--accentBackgroundColor);
	}
}
</style>
