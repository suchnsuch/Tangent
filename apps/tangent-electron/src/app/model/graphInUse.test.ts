import { get } from 'svelte/store'
import { describe, expect, it } from 'vitest'

import { FocusLevel } from 'common/dataTypes/TangentInfo'
import { WritableStore } from 'common/stores'
import graphInUse from './graphInUse'
import type GraphViewState from './GraphViewState'
import type { NodeViewState } from './nodeViewStates'
import type LensViewState from './nodeViewStates/LensViewState'

const fullScreen = {} as GraphViewState
const lensGraph = {} as GraphViewState

function paneWith(lens: Partial<LensViewState>) {
	return { currentLens: new WritableStore(lens) } as unknown as NodeViewState
}

function inUse(level: FocusLevel, pane: NodeViewState) {
	return get(graphInUse(new WritableStore(level), new WritableStore(fullScreen), new WritableStore(pane)))
}

describe('graphInUse', () => {
	it('Should be the full-screen graph while it\'s shown, whatever the current pane', () => {
		expect(inUse(FocusLevel.Graph, paneWith({ graph: lensGraph }))).toBe(fullScreen)
	})

	it('Should be the current pane\'s Graph lens in the thread and in focus modes', () => {
		expect(inUse(FocusLevel.Thread, paneWith({ graph: lensGraph }))).toBe(lensGraph)
		expect(inUse(FocusLevel.File, paneWith({ graph: lensGraph }))).toBe(lensGraph)
	})

	it('Should be nothing in a note, without a pane, or in the Map', () => {
		expect(inUse(FocusLevel.Thread, paneWith({}))).toBeNull()
		expect(inUse(FocusLevel.Thread, null)).toBeNull()
		expect(inUse(FocusLevel.Map, paneWith({ graph: lensGraph }))).toBeNull()
	})

	it('Should follow the pane as its lens changes', () => {
		const lens = new WritableStore<Partial<LensViewState>>({})
		const pane = { currentLens: lens } as unknown as NodeViewState
		const seen: GraphViewState[] = []
		graphInUse(new WritableStore(FocusLevel.Thread), new WritableStore(fullScreen), new WritableStore(pane))
			.subscribe(graph => seen.push(graph))
		lens.set({ graph: lensGraph })
		expect(seen[seen.length - 1]).toBe(lensGraph)
	})
})
