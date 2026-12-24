import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { buildGraph } from 'common/graph/buildGraph'
import { layoutGraph } from 'common/graph/layoutGraph'
import { parseSavedLayout } from 'common/graph/savedGraphLayout'
import { WritableStore } from 'common/stores'
import GraphLayoutState from './GraphLayoutState'
import { type FakeWorkspace, makeWorkspace, note, root } from './graphTestWorkspace'

describe('GraphLayoutState', () => {
	let fake: FakeWorkspace
	let state: GraphLayoutState

	beforeEach(() => {
		fake = makeWorkspace([note('A', ['B']), note('B'), note('C', ['A'])])
		state = new GraphLayoutState(fake.workspace, fake.hasSavedLayout)
	})

	it('Should lay out and save the graph on first use, without a reset message', async () => {
		await state.refresh()
		expect(state.layout.value.size).toBe(3)
		expect(fake.saved).toHaveLength(1)
		expect(fake.messages).toEqual([])
		expect(fake.hasSavedLayout.value).toBe(true)
	})

	it('Should reuse a current saved layout without saving again', async () => {
		await state.refresh()
		const layout = state.layout.value

		const reopened = new GraphLayoutState(fake.workspace, fake.hasSavedLayout)
		await reopened.refresh()
		expect(reopened.layout.value).toEqual(layout)
		expect(reopened.stale.value).toBeNull()
		expect(fake.saved).toHaveLength(1)
	})

	it('Should report a layout that was lost after being saved', async () => {
		const lost = makeWorkspace([note('A', ['B']), note('B')], null, true)
		await new GraphLayoutState(lost.workspace, lost.hasSavedLayout).refresh()
		expect(lost.messages.map(m => m.title)).toEqual(['Graph Layout Rebuilt'])
	})

	it('Should report a corrupt layout even on first use', async () => {
		const corrupt = makeWorkspace([note('A', ['B']), note('B')], '{ "version": 1, ')
		await new GraphLayoutState(corrupt.workspace, corrupt.hasSavedLayout).refresh()
		expect(corrupt.messages).toHaveLength(1)
		expect(corrupt.saved).toHaveLength(1)
	})

	it('Should mark the graph stale without moving anything when notes change', async () => {
		await state.refresh()
		const layout = state.layout.value

		fake.files.children.push(note('D', ['A']))
		await state.refresh()
		expect(state.layout.value).toBe(layout)
		expect(state.stale.value.addedNodes.map(n => n.id)).toEqual(['D.md'])
		expect(fake.saved).toHaveLength(1)
	})

	it('Should update, save and highlight the change', async () => {
		await state.refresh()
		fake.files.children.push(note('D', ['A']))
		await state.refresh()

		await state.update()
		expect(state.stale.value).toBeNull()
		expect(state.layout.value.has('D.md')).toBe(true)
		expect(state.recentChange.value.diff.addedNodes.map(n => n.id)).toEqual(['D.md'])
		expect(fake.saved).toHaveLength(2)
		expect(parseSavedLayout(fake.stored.text).layout.has('D.md')).toBe(true)
	})

	it('Should move saved positions to the new path when a note is renamed', async () => {
		await state.refresh()
		const position = state.layout.value.get('B.md')

		await state.onTreeChange({
			moved: [{ oldPath: `${root}/B.md`, node: { name: 'Renamed', path: `${root}/Renamed.md`, fileType: '.md' } }]
		})
		expect(state.layout.value.get('Renamed.md')).toEqual(position)
		expect(state.layout.value.has('B.md')).toBe(false)
		expect(parseSavedLayout(fake.stored.text).layout.get('Renamed.md')).toEqual(position)
	})

	it('Should keep a layout reorganized in another window when a note is renamed', async () => {
		await state.refresh()
		// Evolve the layout with an update, so it differs from a fresh one
		fake.files.children.push(note('D', ['A']))
		await state.update()
		const other = new GraphLayoutState(fake.workspace, new WritableStore(false))
		await other.refresh()
		await other.reorganize()
		const reorganized = other.layout.value
		expect(state.layout.value).not.toEqual(reorganized)

		const change = {
			moved: [{ oldPath: `${root}/B.md`, node: { name: 'Renamed', path: `${root}/Renamed.md`, fileType: '.md' } }]
		}
		await other.onTreeChange(change)
		await state.onTreeChange(change)

		const { layout } = parseSavedLayout(fake.stored.text)
		expect(layout.get('Renamed.md')).toEqual(reorganized.get('B.md'))
		for (const id of ['A.md', 'C.md', 'D.md']) expect(layout.get(id)).toEqual(reorganized.get(id))
		expect(state.layout.value).toEqual(layout)
	})

	it('Should keep a note\'s position when it\'s renamed while a refresh is loading', async () => {
		await state.refresh()
		const position = state.layout.value.get('C.md')
		fake.updateAutomatically.set(true)

		const reopened = new GraphLayoutState(fake.workspace, fake.hasSavedLayout)
		const refreshed = reopened.refresh()
		const renamed = note('Renamed', ['A'])
		fake.files.children[fake.files.children.findIndex(n => n.name === 'C')] = renamed
		await Promise.all([
			refreshed,
			reopened.onTreeChange({ moved: [{ oldPath: `${root}/C.md`, node: renamed }] })
		])
		expect(reopened.layout.value.get('Renamed.md')).toEqual(position)
		expect(parseSavedLayout(fake.stored.text).layout.get('Renamed.md')).toEqual(position)
	})

	it('Should keep its layout when the file goes missing', async () => {
		await state.refresh()
		const layout = state.layout.value
		fake.stored.text = null
		await state.refresh()
		expect(state.layout.value).toBe(layout)
		expect(fake.messages).toEqual([])
	})

	it('Should ignore tree changes without renames', async () => {
		await state.refresh()
		await state.onTreeChange({ changed: [note('A', ['B'])] })
		expect(fake.saved).toHaveLength(1)
	})

	describe('Updating automatically', () => {
		beforeEach(async () => {
			fake.updateAutomatically.set(true)
			await state.refresh()
		})

		it('Should add a new note near its neighbor without moving any other note', async () => {
			const before = state.layout.value
			fake.files.children.push(note('D', ['A']))
			await state.refresh()

			const after = state.layout.value
			expect(state.stale.value).toBeNull()
			for (const [id, p] of before) expect(after.get(id)).toEqual(p)
			const d = after.get('D.md')
			const a = after.get('A.md')
			const distanceTo = (p: { x: number, y: number }) => Math.hypot(d.x - p.x, d.y - p.y)
			expect(distanceTo(a)).toBeLessThan(Math.max(...[...before.values()].map(distanceTo)))
			expect(state.recentChange.value.diff.addedNodes.map(n => n.id)).toEqual(['D.md'])
			expect(fake.saved).toHaveLength(2)
		})

		it('Should move nothing when a link is added between existing notes', async () => {
			const before = state.layout.value
			fake.files.children.find(n => n.name === 'B').meta = note('B', ['C']).meta
			await state.refresh()

			expect(state.stale.value).toBeNull()
			expect(state.layout.value).toEqual(before)
			expect(parseSavedLayout(fake.stored.text).graph.edges.some(e => e.from === 'B.md' && e.to === 'C.md')).toBe(true)
		})

		it('Should bring a note created empty in from the orphans once it links to something', async () => {
			fake.files.children.push(note('D'))
			await state.refresh()
			const asOrphan = state.layout.value

			fake.files.children.find(n => n.name === 'D').meta = note('D', ['A']).meta
			await state.refresh()
			const linked = state.layout.value

			const distanceToA = (layout: Map<string, { x: number, y: number }>) =>
				Math.hypot(layout.get('D.md').x - layout.get('A.md').x, layout.get('D.md').y - layout.get('A.md').y)
			expect(distanceToA(linked)).toBeLessThan(distanceToA(asOrphan))
			for (const id of ['A.md', 'B.md', 'C.md']) expect(linked.get(id)).toEqual(asOrphan.get(id))
			// It's highlighted like a new note as it moves in
			expect(state.recentChange.value.placedAgain).toEqual(['D.md'])
		})

		it('Should move a note that loses its last link out to the orphans', async () => {
			// C.md only links to A.md, so it sits next to it
			const linked = state.layout.value
			fake.files.children.find(n => n.name === 'C').meta = note('C').meta
			await state.refresh()
			const orphaned = state.layout.value

			const distanceToA = (layout: Map<string, { x: number, y: number }>) =>
				Math.hypot(layout.get('C.md').x - layout.get('A.md').x, layout.get('C.md').y - layout.get('A.md').y)
			const linkLength = Math.hypot(linked.get('A.md').x - linked.get('B.md').x, linked.get('A.md').y - linked.get('B.md').y)
			// Out beyond the island of A.md and B.md, where orphans go
			expect(distanceToA(orphaned)).toBeGreaterThan(linkLength)
			expect(distanceToA(orphaned)).toBeGreaterThan(distanceToA(linked))
			for (const id of ['A.md', 'B.md']) expect(orphaned.get(id)).toEqual(linked.get(id))
			// It's highlighted like a new note as it moves out
			expect(state.recentChange.value.placedAgain).toEqual(['C.md'])
		})

		it('Should compute nothing until a graph is shown again', async () => {
			fake.files.children.push(note('D', ['A']))
			fake.store.notifyChanged()
			expect(state.layout.value.has('D.md')).toBe(false)
			expect(fake.saved).toHaveLength(1)

			await state.refresh()
			expect(state.layout.value.has('D.md')).toBe(true)
		})
	})

	it('Should replace the layout with a fresh one when reorganizing', async () => {
		await state.refresh()
		// Evolve the layout with an update, so it differs from a fresh one
		fake.files.children.push(note('D', ['A']))
		await state.refresh()
		await state.update()

		const reorganized = state.reorganize()
		await Promise.resolve()
		expect(state.organizing.value).toBe(true)
		await reorganized
		expect(state.organizing.value).toBe(false)
		const fresh = layoutGraph(buildGraph(fake.files))
		expect(state.layout.value).toEqual(fresh)
		expect(parseSavedLayout(fake.stored.text).layout).toEqual(fresh)
		expect(state.stale.value).toBeNull()
		expect(state.reorganizing.value).toBe(true)
	})

	describe('Showing graphs', () => {
		beforeEach(() => { vi.useFakeTimers() })
		afterEach(() => { vi.useRealTimers() })

		it('Should refresh and save once however many graphs are shown', async () => {
			fake.updateAutomatically.set(true)
			const refresh = vi.spyOn(state, 'refresh')
			const stops = [state.show(), state.show()]
			await vi.advanceTimersByTimeAsync(0)
			expect(refresh).toHaveBeenCalledTimes(1)
			expect(fake.saved).toHaveLength(1)

			fake.files.children.push(note('D', ['A']))
			fake.store.notifyChanged()
			await vi.advanceTimersByTimeAsync(500)
			expect(refresh).toHaveBeenCalledTimes(2)
			expect(fake.saved).toHaveLength(2)
			stops.forEach(stop => stop())
		})

		it('Should follow the index until the last graph is gone', async () => {
			const refresh = vi.spyOn(state, 'refresh')
			const [stopFirst, stopSecond] = [state.show(), state.show()]
			stopFirst()
			fake.store.notifyChanged()
			await vi.advanceTimersByTimeAsync(500)
			expect(refresh).toHaveBeenCalledTimes(2)

			fake.store.notifyChanged()
			stopSecond()
			fake.store.notifyChanged()
			await vi.advanceTimersByTimeAsync(500)
			expect(refresh).toHaveBeenCalledTimes(2)
		})
	})
})
