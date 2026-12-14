import { beforeEach, describe, expect, it } from 'vitest'

import type { Graph } from 'common/graph/graphTypes'
import type { GraphLayout } from 'common/graph/layoutGraph'
import GraphKeyboard, { type GraphKeyboardContext } from './GraphKeyboard'

function makeGraph(ids: string[], links: [string, string][]): Graph {
	return {
		nodes: ids.map(id => ({ id, kind: 'note', name: id })),
		edges: links.map(([from, to]) => ({ from, to, kind: 'link' }))
	}
}

interface FakeView extends GraphKeyboardContext {
	shown: Graph
	layout: GraphLayout
	hoveredId: string
	nearest: string
	keptInView: string[]
	opened: string[]
}

/**
 * Hub.md with Right.md to its right and Down.md below it, Far.md further right linked to Right.md,
 * and Lonely.md without links far off. Hidden.md has a place in the layout but isn't shown.
 */
function makeView(): FakeView {
	const layout: GraphLayout = new Map([
		['Hub.md', { x: 0, y: 0 }],
		['Right.md', { x: 10, y: 0 }],
		['Down.md', { x: 0, y: 10 }],
		['Far.md', { x: 20, y: 0 }],
		['Lonely.md', { x: 50, y: 50 }],
		['Hidden.md', { x: -10, y: 0 }]
	])
	const view: FakeView = {
		shown: makeGraph(
			['Hub.md', 'Right.md', 'Down.md', 'Far.md', 'Lonely.md'],
			[['Hub.md', 'Right.md'], ['Down.md', 'Hub.md'], ['Right.md', 'Far.md']]),
		layout,
		islands: new Map([['Hub.md', 0], ['Right.md', 0], ['Down.md', 0], ['Far.md', 0], ['Lonely.md', 1]]),
		hoveredId: null,
		nearest: 'Hub.md',
		keptInView: [],
		opened: [],
		nodeNearestCenter: () => view.nearest,
		keepInView: id => view.keptInView.push(id),
		open: id => view.opened.push(id)
	}
	return view
}

describe('GraphKeyboard', () => {
	let view: FakeView
	let keyboard: GraphKeyboard

	beforeEach(() => {
		view = makeView()
		keyboard = new GraphKeyboard(view, 'Meta')
	})

	describe('Arrow keys', () => {
		it('Should select the node nearest the center first', () => {
			expect(keyboard.keydown('ArrowRight')).toBe(true)
			expect(keyboard.selectedId.value).toBe('Hub.md')
			expect(keyboard.keyboardActive.value).toBe(true)
		})

		it('Should move to the linked node in the arrow\'s direction, and keep it in view', () => {
			keyboard.keydown('ArrowRight')
			keyboard.keydown('ArrowRight')
			expect(keyboard.selectedId.value).toBe('Right.md')
			expect(view.keptInView).toEqual(['Hub.md', 'Right.md'])
		})

		it('Should stay put when no linked node lies that way', () => {
			keyboard.keydown('ArrowRight')
			keyboard.keydown('ArrowUp')
			expect(keyboard.selectedId.value).toBe('Hub.md')
		})

		it('Should start from the hovered node', () => {
			view.hoveredId = 'Down.md'
			keyboard.keydown('ArrowUp')
			expect(keyboard.selectedId.value).toBe('Hub.md')
		})

		it('Should start again from the center when the selection is hidden by a filter', () => {
			view.nearest = 'Lonely.md'
			keyboard.selectedId.set('Hub.md')
			keyboard.keyboardActive.set(true)
			view.shown = makeGraph(['Right.md', 'Down.md', 'Lonely.md'], [])
			keyboard.keydown('ArrowRight')
			expect(keyboard.selectedId.value).toBe('Lonely.md')
		})

		it('Should not start from a node that has a place in the layout but isn\'t shown', () => {
			// As a removed note does until the graph is updated
			view.hoveredId = 'Hidden.md'
			keyboard.keydown('ArrowRight')
			expect(keyboard.selectedId.value).toBe('Hub.md')
		})

		it('Should do nothing before the graph is shown', () => {
			view.shown = null
			expect(keyboard.keydown('ArrowRight')).toBe(false)
			expect(keyboard.selectedId.value).toBe(null)
		})
	})

	describe('Enter', () => {
		it('Should open the highlighted node', () => {
			view.hoveredId = 'Down.md'
			expect(keyboard.keydown('Enter')).toBe(true)
			expect(view.opened).toEqual(['Down.md'])
		})

		it('Should do nothing without a highlighted node', () => {
			expect(keyboard.keydown('Enter')).toBe(false)
			expect(view.opened).toEqual([])
		})
	})

	describe('Hovering', () => {
		it('Should keep the highlight on the selection until the pointer moves', () => {
			keyboard.keydown('ArrowRight')
			view.hoveredId = 'Down.md'
			expect(keyboard.focusId).toBe('Hub.md')

			keyboard.pointerMoved()
			expect(keyboard.focusId).toBe('Down.md')
		})

		it('Should highlight the selection again once nothing is hovered', () => {
			keyboard.keydown('ArrowRight')
			keyboard.pointerMoved()
			expect(keyboard.focusId).toBe('Hub.md')
		})
	})

	describe('Aiming with Shift', () => {
		beforeEach(() => {
			view.hoveredId = 'Hub.md'
		})

		it('Should start aiming from the highlighted node without using the key', () => {
			expect(keyboard.keydown('Shift', { shift: true })).toBe(false)
			expect(keyboard.aim.value).toEqual({ mode: 'neighbor', origin: 'Hub.md', target: 'Hub.md' })
			expect(keyboard.selectedId.value).toBe('Hub.md')
		})

		it('Should move the aim but not the selection, then move there on letting go', () => {
			keyboard.keydown('Shift', { shift: true })
			expect(keyboard.keydown('ArrowDown', { shift: true })).toBe(true)
			expect(keyboard.aim.value.target).toBe('Down.md')
			expect(keyboard.selectedId.value).toBe('Hub.md')

			keyboard.keyup('Shift')
			expect(keyboard.aim.value).toBe(null)
			expect(keyboard.selectedId.value).toBe('Down.md')
		})

		it('Should aim only among the starting node and its neighbors', () => {
			keyboard.keydown('Shift', { shift: true })
			keyboard.keydown('ArrowRight', { shift: true })
			keyboard.keydown('ArrowRight', { shift: true })
			// Far.md is further right, but isn't linked to Hub.md
			expect(keyboard.aim.value.target).toBe('Right.md')
		})

		it('Should stop aiming without moving on Escape, even while Shift is held', () => {
			keyboard.keydown('Shift', { shift: true })
			keyboard.keydown('ArrowDown', { shift: true })
			expect(keyboard.keydown('Escape', { shift: true })).toBe(true)
			keyboard.keyup('Shift')
			expect(keyboard.selectedId.value).toBe('Hub.md')
		})

		it('Should leave Shift with other keys alone, such as shortcuts', () => {
			keyboard.keydown('Shift', { shift: true })
			expect(keyboard.keydown('Enter', { shift: true })).toBe(false)
			expect(view.opened).toEqual([])
		})

		it('Should stop aiming when the view loses focus', () => {
			keyboard.keydown('Shift', { shift: true })
			keyboard.keydown('ArrowDown', { shift: true })
			keyboard.cancelAim()
			keyboard.keyup('Shift')
			expect(keyboard.selectedId.value).toBe('Hub.md')
		})
	})

	describe('Aiming at islands with Mod', () => {
		beforeEach(() => {
			view.hoveredId = 'Hub.md'
		})

		it('Should aim at the nearest node of another island, then move there on letting go', () => {
			expect(keyboard.keydown('Meta', { mod: true })).toBe(false)
			expect(keyboard.keydown('ArrowDown', { mod: true })).toBe(true)
			expect(keyboard.aim.value).toEqual({ mode: 'island', origin: 'Hub.md', target: 'Lonely.md' })
			expect(keyboard.selectedId.value).toBe('Hub.md')

			keyboard.keyup('Meta')
			expect(keyboard.aim.value).toBe(null)
			expect(keyboard.selectedId.value).toBe('Lonely.md')
			expect(keyboard.keyboardActive.value).toBe(true)
		})

		it('Should step from island to island, not within one', () => {
			keyboard.keydown('Meta', { mod: true })
			keyboard.keydown('ArrowRight', { mod: true })
			// Right.md and Far.md are closer, but in Hub.md's own island
			expect(keyboard.aim.value.target).toBe('Lonely.md')
		})

		it('Should leave a pin behind when moving to another island', () => {
			keyboard.togglePin('Hub.md')
			keyboard.keydown('Meta', { mod: true })
			keyboard.keydown('ArrowDown', { mod: true })
			keyboard.keyup('Meta')
			expect(keyboard.pinnedId.value).toBe(null)
			expect(keyboard.selectedId.value).toBe('Lonely.md')
		})

		it('Should stop aiming when Mod goes with another key, such as a shortcut', () => {
			keyboard.keydown('Meta', { mod: true })
			keyboard.keydown('ArrowDown', { mod: true })
			expect(keyboard.keydown('f', { mod: true })).toBe(false)
			expect(keyboard.aim.value).toBe(null)
			keyboard.keyup('Meta')
			expect(keyboard.selectedId.value).toBe('Hub.md')
		})

		it('Should take over from aiming with Shift, but not the other way round', () => {
			keyboard.keydown('Shift', { shift: true })
			keyboard.keydown('Meta', { mod: true, shift: true })
			expect(keyboard.aim.value.mode).toBe('island')
			keyboard.keydown('Shift', { mod: true, shift: true })
			expect(keyboard.aim.value.mode).toBe('island')
		})
	})

	describe('Search', () => {
		it('Should give a selected search match the highlight, even over the hovered node', () => {
			view.hoveredId = 'Down.md'
			keyboard.select('Far.md')
			expect(keyboard.focusId).toBe('Far.md')
			keyboard.keydown('ArrowLeft')
			expect(keyboard.selectedId.value).toBe('Right.md')
		})

		it('Should let go of the selection when the search is emptied', () => {
			keyboard.select('Far.md')
			keyboard.clearSelection()
			expect(keyboard.selectedId.value).toBe(null)
			expect(keyboard.keyboardActive.value).toBe(false)
		})
	})

	describe('Pinning', () => {
		it('Should pin a node and select it, so the arrows start there', () => {
			keyboard.togglePin('Hub.md')
			expect(keyboard.shownPinId).toBe('Hub.md')
			keyboard.keydown('ArrowRight')
			expect(keyboard.selectedId.value).toBe('Right.md')
		})

		it('Should unpin a pinned node and clear the selection', () => {
			keyboard.togglePin('Hub.md')
			keyboard.togglePin('Hub.md')
			expect(keyboard.pinnedId.value).toBe(null)
			expect(keyboard.selectedId.value).toBe(null)
		})

		it('Should keep the arrows within the pinned node and its neighbors', () => {
			keyboard.togglePin('Hub.md')
			keyboard.keydown('ArrowRight')
			keyboard.keydown('ArrowRight')
			expect(keyboard.selectedId.value).toBe('Right.md')
		})

		it('Should start from the pinned node when the highlight is outside its neighbors', () => {
			keyboard.togglePin('Hub.md')
			keyboard.pointerMoved()
			view.hoveredId = 'Far.md'
			keyboard.keydown('ArrowDown')
			expect(keyboard.selectedId.value).toBe('Down.md')
		})

		it('Should let go of a pin while its node is hidden', () => {
			keyboard.togglePin('Hub.md')
			view.shown = makeGraph(['Right.md'], [])
			expect(keyboard.shownPinId).toBe(null)
		})
	})

	describe('Preview', () => {
		it('Should open a preview of the highlighted node with Space, and close it again', () => {
			view.hoveredId = 'Down.md'
			expect(keyboard.keydown(' ')).toBe(true)
			expect(keyboard.previewOpen.value).toBe(true)
			expect(keyboard.selectedId.value).toBe('Down.md')
			expect(keyboard.keyboardActive.value).toBe(true)

			expect(keyboard.keydown(' ')).toBe(true)
			expect(keyboard.previewOpen.value).toBe(false)
		})

		it('Should keep the preview open while moving', () => {
			view.hoveredId = 'Hub.md'
			keyboard.keydown(' ')
			keyboard.keydown('ArrowRight')
			expect(keyboard.previewOpen.value).toBe(true)
			expect(keyboard.focusId).toBe('Right.md')
		})

		it('Should leave Space with a modifier alone', () => {
			view.hoveredId = 'Hub.md'
			keyboard.keydown(' ', { mod: true })
			expect(keyboard.previewOpen.value).toBe(false)
		})
	})

	describe('Escape', () => {
		it('Should undo one thing per press: the aim, the preview, the pin, the selection, then leave', () => {
			keyboard.togglePin('Hub.md')
			keyboard.keydown(' ')
			keyboard.keydown('Shift', { shift: true })
			keyboard.keydown('ArrowDown', { shift: true })
			keyboard.keyup('Shift')
			// Selecting Down.md, a neighbor of the pin, keeps the pin; now aim again from there
			keyboard.keydown('Shift', { shift: true })
			keyboard.keydown('ArrowUp', { shift: true })

			expect(keyboard.keydown('Escape')).toBe(true)
			expect(keyboard.aim.value).toBe(null)
			expect(keyboard.keydown('Escape')).toBe(true)
			expect(keyboard.previewOpen.value).toBe(false)
			expect(keyboard.keydown('Escape')).toBe(true)
			expect(keyboard.shownPinId).toBe(null)
			// Unpinning clears the selection too, so nothing is left
			expect(keyboard.keydown('Escape')).toBe(false)
		})

		it('Should unpin first, which clears the selection with it', () => {
			keyboard.togglePin('Hub.md')
			keyboard.keydown('ArrowRight')
			expect(keyboard.keydown('Escape')).toBe(true)
			expect(keyboard.pinnedId.value).toBe(null)
			expect(keyboard.selectedId.value).toBe(null)
			expect(keyboard.keydown('Escape')).toBe(false)
		})

		it('Should clear the selection, then be left for leaving the graph', () => {
			keyboard.keydown('ArrowRight')
			expect(keyboard.keydown('Escape')).toBe(true)
			expect(keyboard.selectedId.value).toBe(null)
			expect(keyboard.keyboardActive.value).toBe(false)
			expect(keyboard.keydown('Escape')).toBe(false)
		})

		it('Should skip a selection that isn\'t drawn while another node is hovered', () => {
			keyboard.keydown('ArrowRight')
			keyboard.pointerMoved()
			view.hoveredId = 'Down.md'
			expect(keyboard.keydown('Escape')).toBe(false)
		})

		it('Should skip a selection hidden by a filter', () => {
			keyboard.keydown('ArrowRight')
			view.shown = makeGraph(['Right.md'], [])
			expect(keyboard.keydown('Escape')).toBe(false)
		})
	})
})
