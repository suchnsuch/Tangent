import { derived, type Readable } from 'svelte/store'

import { FocusLevel } from 'common/dataTypes/TangentInfo'
import type GraphViewState from './GraphViewState'
import type { NodeViewState } from './nodeViewStates'

/**
 * The graph that graph commands act on: the full-screen one while it's shown, otherwise the current
 * pane's lens when it's a graph, or null
 */
export default function graphInUse(
	focusLevel: Readable<FocusLevel>,
	fullScreenGraph: Readable<GraphViewState>,
	currentPane: Readable<NodeViewState>
): Readable<GraphViewState> {
	return derived([focusLevel, fullScreenGraph, currentPane], ([level, graph, pane], set) => {
		if (level === FocusLevel.Graph) {
			set(graph)
		}
		else if (level === FocusLevel.Map || !pane) {
			set(null)
		}
		else {
			return pane.currentLens.subscribe(lens => set(lens?.graph ?? null))
		}
	}, null as GraphViewState)
}
