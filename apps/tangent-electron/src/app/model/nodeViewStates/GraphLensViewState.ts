import { derived, type Readable } from 'svelte/store'

import { selectDetailsPane } from 'app/utils/selection'
import GraphLensView from 'app/views/node-views/GraphLensView.svelte'
import GraphLensSettingsView from 'app/views/node-views/GraphLensSettingsView.svelte'
import { noteIdsInSet } from 'common/graph/noteIdsInSet'
import { type default as GraphLensSettings, graphZoomDefinition } from 'common/settings/GraphLensSettings'
import ZoomSetting from 'common/settings/ZoomSetting'
import { WritableStore } from 'common/stores'
import GraphViewState from '../GraphViewState'
import type { SetLensViewState } from './LensViewState'
import type { SetViewState } from './SetViewState'

export default class GraphLensViewState implements SetLensViewState {
	readonly parent: SetViewState
	readonly settings: GraphLensSettings

	/** The graph ids of the notes in the set */
	readonly notes: Readable<Set<string>>
	readonly graph: GraphViewState

	constructor(parent: SetViewState, settings: GraphLensSettings) {
		this.parent = parent
		this.settings = settings

		const workspace = parent.context.workspace
		this.notes = derived(parent.nodes, nodes => noteIdsInSet(workspace.directoryStore.files.path, nodes))

		const { showTags, showUnresolved, orphans, scope, groups } = settings
		this.graph = new GraphViewState(workspace, workspace.viewState.graphLayout, {
			zoom: new ZoomSetting(graphZoomDefinition),
			pan: new WritableStore(null),
			search: new WritableStore(''),
			showTags,
			showUnresolved,
			orphans,
			scope,
			groups,
			notes: this.notes
		})

		// The Graph Filters open from the pane's settings, so Search Graph needs those shown
		this.graph.filtersOpen.subscribe(open => {
			if (open) parent.showSettings?.set(true)
		})
	}

	get viewComponent() { return GraphLensView }
	get settingsComponent() { return GraphLensSettingsView }

	focus(element: HTMLElement): boolean {
		if (this.parent.details?.value?.open && selectDetailsPane(element)) return true

		const view = element?.querySelector('.GraphView')
		if (view instanceof HTMLElement) {
			view.focus()
			return true
		}
		return false
	}

	dispose() {
		this.graph.dispose()
	}
}
