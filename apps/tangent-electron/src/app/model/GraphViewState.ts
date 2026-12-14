import type { Readable } from 'svelte/store'

import type { Point } from 'common/geometry'
import type ZoomSetting from 'common/settings/ZoomSetting'
import type { WritableStore } from 'common/stores'
import type GraphLayoutState from './GraphLayoutState'

/** Where a graph keeps what it shows, so that each can save it in its own place, or not at all */
export interface GraphViewOptions {
	/** Scales layout positions on screen */
	zoom: ZoomSetting
	/** The screen offset of the layout's origin, or null to fit the graph to the view */
	pan: WritableStore<Point>
	/** The graph ids of the only notes to show: those in the lens's set */
	notes: Readable<Set<string>>
}

/** One graph being shown, as a Graph lens */
export default class GraphViewState {
	/** The graph and layout, shared with every other graph shown */
	readonly layoutState: GraphLayoutState
	readonly options: GraphViewOptions

	constructor(layoutState: GraphLayoutState, options: GraphViewOptions) {
		this.layoutState = layoutState
		this.options = options
	}
}
