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

/** What a Graph lens shows. Where you're looking isn't saved, so that panning doesn't change files. */
export default class GraphLensSettings extends LensSettings {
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
