import GraphCommand, { type GraphCommandContext } from './GraphCommand'

export default class SearchGraphCommand extends GraphCommand {
	execute(context?: GraphCommandContext) {
		// The Graph Filters panel opens with its search field focused
		const filtersOpen = this.graphFrom(context).filtersOpen
		filtersOpen.set(!filtersOpen.value)
	}

	getLabel() {
		return 'Search Graph'
	}

	getTooltip() {
		return 'Opens the Graph Filters to search for notes, which stay bright while the rest of the graph fades back, or closes them again.'
	}
}
