<script lang="ts">
import type GraphLensViewState from 'app/model/nodeViewStates/GraphLensViewState'
import GraphFiltersButton from '../Tangent/GraphFiltersButton.svelte'

let {
	state,
} : {
	state: GraphLensViewState
} = $props()

// As long as the settings take to slide in
const settleTime = 200

</script>

<!-- Switching between two Graph lenses only changes the state -->
{#key state}
	<GraphFiltersButton graphState={state.graph} placement="bottom-start" {settleTime} />
{/key}
