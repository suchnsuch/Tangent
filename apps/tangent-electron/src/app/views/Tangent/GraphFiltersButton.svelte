<script lang="ts">
import type { Placement } from '@popperjs/core'
import { onMount } from 'svelte'

import type GraphViewState from 'app/model/GraphViewState'
import PopUpButton from 'app/utils/PopUpButton.svelte'
import SvgIcon from 'app/views/smart-icons/SVGIcon.svelte'
import { isGraphFilterActive } from 'common/graph/filterGraph'
import GraphControls from './GraphControls.svelte'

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
const { options } = graphState
const { showTags, showUnresolved, orphans, scope } = options

let active = $derived(isGraphFilterActive({
	showTags: $showTags,
	showUnresolved: $showUnresolved,
	orphans: $orphans,
	scope: $scope
}))

let popUp: PopUpButton = null
onMount(() => {
	const timeout = setTimeout(() => popUp?.updatePosition(), settleTime)
	return () => clearTimeout(timeout)
})

</script>

<PopUpButton name="Graph Filters"
	bind:this={popUp}
	buttonClass="subtle arrowNavigate"
	{placement}
	menuMode="low-profile"
	tooltip="Filter and color the notes shown in the graph."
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
