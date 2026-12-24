import { describe, expect, it } from 'vitest'
import { get } from 'svelte/store'

import { FocusLevel } from 'common/dataTypes/TangentInfo'
import GraphLensSettings from 'common/settings/GraphLensSettings'
import { WritableStore } from 'common/stores'
import type GraphViewState from './GraphViewState'
import type Tangent from './Tangent'
import type Workspace from './Workspace'
import type LensViewState from './nodeViewStates/LensViewState'
import workspaceGraph from './workspaceGraph'

function setUp() {
	const root = { path: '/Workspace' }
	const graph = {} as GraphViewState
	const state = {
		lensTypeOverride: null as string,
		currentLens: new WritableStore<Partial<LensViewState>>({ graph })
	}
	const lookups: unknown[] = []
	const tangent = {
		focusLevel: new WritableStore(FocusLevel.Thread),
		context: { createChild: () => ({ getState: (node: unknown) => (lookups.push(node), state) }) }
	} as unknown as Tangent
	const workspace = { directoryStore: { files: root } } as unknown as Workspace
	const store = workspaceGraph(workspace, tangent)
	return { root, graph, state, lookups, tangent, store }
}

describe('workspaceGraph', () => {
	it('Should look nothing up until the Graph View is shown', () => {
		const { lookups, store } = setUp()
		expect(get(store)).toBeNull()
		expect(lookups).toEqual([])
	})

	it('Should show the workspace folder\'s Graph lens, and keep it after leaving', () => {
		const { root, graph, state, lookups, tangent, store } = setUp()
		const shown: GraphViewState[] = []
		store.subscribe(g => shown.push(g))

		tangent.focusLevel.set(FocusLevel.Graph)
		expect(shown.at(-1)).toBe(graph)
		expect(lookups).toEqual([root])
		expect(state.lensTypeOverride).toBe(GraphLensSettings.staticType)

		tangent.focusLevel.set(FocusLevel.Map)
		tangent.focusLevel.set(FocusLevel.Graph)
		expect(shown.at(-1)).toBe(graph)
		expect(lookups).toEqual([root])
	})

	it('Should show nothing while the lens is loading', () => {
		const { state, tangent, store } = setUp()
		// What a set shows while its settings load
		state.currentLens.set({})
		tangent.focusLevel.set(FocusLevel.Graph)
		expect(get(store)).toBeNull()
	})
})
