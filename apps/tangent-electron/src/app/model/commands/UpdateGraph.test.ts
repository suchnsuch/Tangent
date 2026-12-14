import { describe, expect, it } from 'vitest'

import type { GraphDiff } from 'common/graph/diffGraph'
import { WritableStore } from 'common/stores'
import type { Workspace } from '..'
import UpdateGraphCommand from './UpdateGraph'

function makeWorkspace() {
	const stale = new WritableStore<GraphDiff>(null)
	let updates = 0
	const workspace = {
		viewState: {
			graphLayout: {
				stale,
				update: () => { updates++ }
			}
		}
	} as unknown as Workspace
	return { workspace, stale, updates: () => updates }
}

describe('UpdateGraphCommand', () => {
	it('Should only be available while the graph is stale', () => {
		const { workspace, stale } = makeWorkspace()
		const command = new UpdateGraphCommand(workspace)
		expect(command.canExecute()).toBe(false)
		stale.set({ addedNodes: [], removedNodes: [], addedEdges: [], removedEdges: [] })
		expect(command.canExecute()).toBe(true)
	})

	it('Should update the graph', () => {
		const { workspace, updates } = makeWorkspace()
		new UpdateGraphCommand(workspace).execute()
		expect(updates()).toBe(1)
	})
})
