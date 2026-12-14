import { describe, expect, it } from 'vitest'

import { WritableStore } from 'common/stores'
import type { Workspace } from '..'
import type GraphViewState from '../GraphViewState'
import SearchGraphCommand from './SearchGraph'

function makeGraph() {
	return { filtersOpen: new WritableStore(false) } as unknown as GraphViewState
}

function makeCommand(graphInUse: GraphViewState) {
	return new SearchGraphCommand({
		viewState: { graphInUse: new WritableStore(graphInUse) }
	} as unknown as Workspace)
}

describe('SearchGraphCommand', () => {
	it('Should only run when a graph is in use', () => {
		expect(makeCommand(makeGraph()).canExecute()).toBe(true)
		expect(makeCommand(null).canExecute()).toBe(false)
	})

	it('Should open the Graph Filters of the graph in use, and close them again', () => {
		const graph = makeGraph()
		const command = makeCommand(graph)
		command.execute()
		expect(graph.filtersOpen.value).toBe(true)
		command.execute()
		expect(graph.filtersOpen.value).toBe(false)
	})

	it('Should act on a given graph rather than the one in use', () => {
		const [inUse, given] = [makeGraph(), makeGraph()]
		makeCommand(inUse).execute({ graph: given })
		expect(inUse.filtersOpen.value).toBe(false)
		expect(given.filtersOpen.value).toBe(true)
	})
})
