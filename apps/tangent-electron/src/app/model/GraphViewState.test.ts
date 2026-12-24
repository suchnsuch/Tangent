import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Point } from 'common/geometry'
import type { OrphanMode } from 'common/graph/filterGraph'
import { graphZoomDefinition } from 'common/settings/GraphLensSettings'
import ZoomSetting from 'common/settings/ZoomSetting'
import { WritableStore } from 'common/stores'
import GraphLayoutState from './GraphLayoutState'
import GraphViewState from './GraphViewState'
import { type FakeWorkspace, makeWorkspace, note, queryResults, root } from './graphTestWorkspace'

describe('GraphViewState', () => {
	let fake: FakeWorkspace
	let layoutState: GraphLayoutState
	let state: GraphViewState

	function makeState() {
		return new GraphViewState(fake.workspace, layoutState, {
			zoom: new ZoomSetting(graphZoomDefinition),
			pan: new WritableStore<Point>({ x: 10, y: 20 }),
			search: new WritableStore(''),
			showTags: new WritableStore(true),
			showUnresolved: new WritableStore(true),
			orphans: new WritableStore<OrphanMode>('show'),
			groups: new WritableStore([]),
			scope: new WritableStore(''),
			notes: new WritableStore(new Set<string>())
		})
	}

	beforeEach(() => {
		fake = makeWorkspace([note('A', ['B']), note('B'), note('C', ['A'])])
		layoutState = new GraphLayoutState(fake.workspace, fake.hasSavedLayout)
		state = makeState()
	})

	it('Should fit every graph to the new layout when reorganizing, until disposed', async () => {
		const other = makeState()
		const disposed = makeState()
		disposed.dispose()
		await layoutState.reorganize()
		expect(state.options.pan.value).toBeNull()
		expect(other.options.pan.value).toBeNull()
		expect(disposed.options.pan.value).toEqual({ x: 10, y: 20 })
	})

	it('Should pass search steps to the shown graph, and drop them once it\'s gone', () => {
		const steps: number[] = []
		const stop = state.onSearchStep(direction => steps.push(direction))
		state.stepSearch(1)
		state.stepSearch(-1)
		stop()
		state.stepSearch(1)
		expect(steps).toEqual([1, -1])
	})

	describe('Queries', () => {
		const settle = () => new Promise(resolve => setTimeout(resolve))

		afterEach(() => {
			state.stopQueries()
			vi.useRealTimers()
		})

		it('Should resolve the scope and groups to node ids right away the first time', async () => {
			state.resolveQueries('Notes with #first', [{ query: 'Notes with #last', color: 'green' }])
			await settle()
			expect([...state.scopeIds.value]).toEqual(['A.md', 'B.md'])
			expect(state.groups.value.map(g => [...g.members])).toEqual([['C.md']])
			expect(state.groupErrors.value).toEqual([null])
		})

		it('Should show nothing outside the scope before it first resolves', () => {
			state.resolveQueries('Notes with #first', [])
			expect(state.scopeIds.value).toEqual(new Set())
		})

		it('Should report a group whose query can\'t be run, and color nothing for it', async () => {
			state.resolveQueries('', [
				{ query: 'Notes with (', color: 'red' },
				{ query: 'Notes with #last', color: 'green' }
			])
			await settle()
			expect(state.groupErrors.value).toEqual(['The query isn\'t finished.', null])
			expect(state.groups.value.map(g => [...g.members])).toEqual([['C.md']])
			expect(state.scopeIds.value).toBe(null)
		})

		it('Should report a scope whose query can\'t be run, and show everything', async () => {
			state.resolveQueries('Notes with (', [])
			await settle()
			expect(state.scopeError.value).toBe('The query isn\'t finished.')
			expect(state.scopeIds.value).toBe(null)
		})

		it('Should explain a query the parser can\'t read in plain words', async () => {
			state.resolveQueries('todo', [{ query: 'todo', color: 'red' }])
			await settle()
			const explanation = 'Start with what to find, e.g. Notes named \'todo\''
			expect(state.scopeError.value).toBe(explanation)
			expect(state.groupErrors.value).toEqual([explanation])
		})

		it('Should wait for typing to pause after the first time', async () => {
			state.resolveQueries('Notes with #first', [])
			await settle()
			vi.useFakeTimers()
			state.resolveQueries('Notes with #last', [])
			await vi.advanceTimersByTimeAsync(100)
			expect([...state.scopeIds.value]).toEqual(['A.md', 'B.md'])
			await vi.advanceTimersByTimeAsync(400)
			expect([...state.scopeIds.value]).toEqual(['C.md'])
		})

		it('Should resolve the queries again when the graph changes', async () => {
			const growing = { items: [{ path: `${root}/A.md` }] }
			queryResults['Notes with #growing'] = growing
			state.resolveQueries('Notes with #growing', [])
			await settle()

			growing.items.push({ path: `${root}/C.md` })
			vi.useFakeTimers()
			await layoutState.refresh()
			await vi.advanceTimersByTimeAsync(400)
			expect(state.scopeIds.value.has('C.md')).toBe(true)
		})
	})
})
