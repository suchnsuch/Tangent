import { derived, type Readable } from 'svelte/store'

import { FocusLevel } from 'common/dataTypes/TangentInfo'
import GraphLensSettings from 'common/settings/GraphLensSettings'
import type GraphViewState from './GraphViewState'
import type Tangent from './Tangent'
import type Workspace from './Workspace'
import type LensViewState from './nodeViewStates/LensViewState'
import type { BaseSetViewState } from './nodeViewStates/SetViewState'

/**
 * The graph the Graph focus level shows: the workspace folder's first Graph lens. If the folder has
 * none, it gains one. It is looked up the first time the Graph focus level is shown, so that nothing
 * is added to the workspace folder before then, and kept from then on. Null until then.
 */
export default function workspaceGraph(workspace: Workspace, tangent: Tangent): Readable<GraphViewState> {
	let lens: Readable<LensViewState> = null
	return derived(tangent.focusLevel, (focusLevel, set) => {
		if (!lens && focusLevel === FocusLevel.Graph) lens = workspaceGraphLens(workspace, tangent)
		if (!lens) {
			set(null)
			return
		}
		return lens.subscribe(current => set(current?.graph ?? null))
	}, null as GraphViewState)
}

function workspaceGraphLens(workspace: Workspace, tangent: Tangent): Readable<LensViewState> {
	// A context of its own, so that the workspace folder's pane in the thread keeps its own lens
	const state = tangent.context.createChild().getState(workspace.directoryStore.files, true) as BaseSetViewState
	// The override adds a Graph lens to the folder when it has none
	state.lensTypeOverride = GraphLensSettings.staticType
	return state.currentLens
}
