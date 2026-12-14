import type { OrphanMode } from 'common/graph/filterGraph'
import type { HighlightColorName } from 'common/highlightColors'
import { WritableStore } from 'common/stores'
import { LensSettings, type LensSettingsType } from './LensSettings'
import type { SettingDefinition } from './Setting'

/** Shared by every graph, so that they all zoom alike */
export const graphZoomDefinition: SettingDefinition<number> = {
	defaultValue: 1,
	range: {
		min: .05,
		max: 6
	}
}

/** A group in the graph: notes matching the query take the color */
export interface GraphGroupDefinition {
	query: string
	/** A theme highlight color, so groups follow the theme */
	color: HighlightColorName
}

/** What a Graph lens shows. Where you're looking isn't saved, so that panning doesn't change files. */
export default class GraphLensSettings extends LensSettings {
	showTags = new WritableStore(true)
	showUnresolved = new WritableStore(true)
	orphans = new WritableStore<OrphanMode>('show')
	/** A query narrowing the set's notes to those it matches, or empty for all of them */
	scope = new WritableStore('')
	/** Ordered; a note takes the color of the first group it matches */
	groups = new WritableStore<GraphGroupDefinition[]>([])

	constructor(patch?: any) {
		super({ name: GraphLensSettings.staticName })
		if (patch) this.applyPatch(patch)
		this.setupObservables()
	}

	get type() { return GraphLensSettings.staticType }
	static get staticType() { return 'GraphLensSettings' }
	static get staticName() { return 'Graph' }
	static get staticIcon() { return 'graph.svg#graph' }
	static get staticDescription() {
		return 'Displays notes as a graph of the links between them.'
	}

	getIcon(): string | string[] {
		return GraphLensSettings.staticIcon
	}
}

GraphLensSettings satisfies LensSettingsType
