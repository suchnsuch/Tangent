<script lang="ts">
import { getContext } from 'svelte'

import { getLinkDirectionFromEvent } from 'app/events'
import type { Workspace } from 'app/model'
import type GraphLensViewState from 'app/model/nodeViewStates/GraphLensViewState'
import type { TreeNode } from 'common/trees'
import GraphView from '../Tangent/GraphView.svelte'
import type { NodeViewProps } from './nodeView'

const workspace = getContext('workspace') as Workspace

let {
	state,
	layout = 'fill',
	extraTop = 0,
	extraBottom = 0,
	onNavigate,
} : NodeViewProps & {
	state: GraphLensViewState
} = $props()

let notes = $derived(state.notes)

function open(target: TreeNode, event: MouseEvent | KeyboardEvent) {
	onNavigate?.({
		origin: state.parent.node,
		target,
		direction: getLinkDirectionFromEvent(event, workspace)
	})
}

</script>

<main class={`GraphLensView layout-${layout}`}
	style:padding-top={extraTop + 'px'}
	style:padding-bottom={extraBottom + 'px'}
>
	<div class="graph">
		<!-- Switching between two Graph lenses only changes the state -->
		{#key state}
			<GraphView graphState={state.graph} pane scrollThrough={layout === 'auto'} {open} />
		{/key}
		{#if $notes.size === 0}
			<p>There are no notes here to show in a graph.</p>
		{/if}
	</div>
</main>

<style lang="scss">
main {
	box-sizing: border-box;

	&.layout-fill {
		position: absolute;
		inset: 0;
	}
	&.layout-auto {
		height: 30em;
	}
}

.graph {
	position: relative;
	height: 100%;
}

p {
	position: absolute;
	inset: 0;
	margin: 0;

	display: flex;
	align-items: center;
	justify-content: center;

	color: var(--deemphasizedTextColor);
	pointer-events: none;
}
</style>
