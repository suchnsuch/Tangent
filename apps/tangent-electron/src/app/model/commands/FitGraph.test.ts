import { describe, expect, it } from 'vitest'

import { WritableStore } from 'common/stores'
import type { Workspace } from '..'
import type GraphViewState from '../GraphViewState'
import FitGraphCommand from './FitGraph'

function makeCommand(graphInUse: Partial<GraphViewState>) {
	return new FitGraphCommand({
		viewState: { graphInUse: new WritableStore(graphInUse) }
	} as unknown as Workspace)
}

describe('FitGraphCommand', () => {
	it('Should only run when a graph is in use', () => {
		expect(makeCommand({}).canExecute()).toBe(true)
		expect(makeCommand(null).canExecute()).toBe(false)
	})

	it('Should fit the graph in use', () => {
		let fits = 0
		makeCommand({ fit: () => { fits++ } }).execute()
		expect(fits).toBe(1)
	})
})
