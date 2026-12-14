import { describe, expect, it } from 'vitest'

import { WritableStore } from 'common/stores'
import type { Workspace } from '..'
import ReorganizeGraphCommand from './ReorganizeGraph'

function makeWorkspace(hasGraph: boolean, confirmed: boolean) {
	let reorganized = 0
	const workspace = {
		api: {
			system: {
				messageDialog: async () => ({ response: confirmed ? 1 : 0 })
			}
		},
		viewState: {
			graphInUse: new WritableStore(hasGraph ? {} : null),
			graphLayout: {
				reorganize: async () => { reorganized++ }
			}
		}
	} as unknown as Workspace
	return { workspace, reorganized: () => reorganized }
}

describe('ReorganizeGraphCommand', () => {
	it('Should only run when a graph is in use', () => {
		expect(new ReorganizeGraphCommand(makeWorkspace(true, true).workspace).canExecute()).toBe(true)
		expect(new ReorganizeGraphCommand(makeWorkspace(false, true).workspace).canExecute()).toBe(false)
	})

	it('Should reorganize once confirmed', async () => {
		const { workspace, reorganized } = makeWorkspace(true, true)
		await new ReorganizeGraphCommand(workspace).execute()
		expect(reorganized()).toBe(1)
	})

	it('Should do nothing when canceled', async () => {
		const { workspace, reorganized } = makeWorkspace(true, false)
		await new ReorganizeGraphCommand(workspace).execute()
		expect(reorganized()).toBe(0)
	})
})
