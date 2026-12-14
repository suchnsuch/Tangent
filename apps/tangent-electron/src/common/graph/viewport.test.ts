import { describe, expect, it } from 'vitest'

import { besideNode, centerPoints, fitPoints, keepInView, nearestNode, zoomAround } from './viewport'

describe('fitPoints', () => {
	it('Should fit the points inside the margin, centered', () => {
		// 100 wide and 50 high, into a 220 by 220 view with 10 around: the width decides
		const viewport = fitPoints([{ x: 0, y: 0 }, { x: 100, y: 50 }], { width: 220, height: 220 }, 10)
		expect(viewport).toEqual({ zoom: 2, pan: { x: 10, y: 60 } })
	})

	it('Should zoom in no further than the limit', () => {
		const viewport = fitPoints([{ x: 0, y: 0 }, { x: 10, y: 10 }], { width: 220, height: 220 }, 10, 3)
		expect(viewport.zoom).toBe(3)
		// The points' middle is still at the view's middle
		expect(viewport.pan).toEqual({ x: 110 - 5 * 3, y: 110 - 5 * 3 })
	})

	it('Should treat a single point as one unit wide', () => {
		expect(fitPoints([{ x: 5, y: 5 }], { width: 120, height: 120 }, 10)).toEqual({ zoom: 100, pan: { x: -440, y: -440 } })
	})

	it('Should give nothing for no points', () => {
		expect(fitPoints([], { width: 100, height: 100 }, 10)).toBe(null)
	})
})

describe('centerPoints', () => {
	it('Should put the middle of the points at the middle of the view', () => {
		expect(centerPoints([{ x: 0, y: 0 }, { x: 100, y: 50 }], { width: 220, height: 220 }, .5)).toEqual({ x: 85, y: 97.5 })
	})
})

describe('keepInView', () => {
	const pan = { x: 0, y: 0 }

	it('Should leave the pan alone when the point is well inside', () => {
		expect(keepInView({ x: 50, y: 50 }, pan, { width: 100, height: 100 }, 10)).toBe(pan)
	})

	it('Should pan just far enough to bring the point inside the margin', () => {
		expect(keepInView({ x: 5, y: 95 }, pan, { width: 100, height: 100 }, 10)).toEqual({ x: 5, y: -5 })
		expect(keepInView({ x: 120, y: 50 }, { x: -10, y: 0 }, { width: 100, height: 100 }, 10)).toEqual({ x: -30, y: 0 })
	})
})

describe('zoomAround', () => {
	it('Should keep the graph under the anchor in place', () => {
		const pan = { x: 30, y: -20 }
		const anchor = { x: 100, y: 80 }
		const next = zoomAround(pan, anchor, 2, 5)
		// The graph point under the anchor, before and after
		const before = { x: (anchor.x - pan.x) / 2, y: (anchor.y - pan.y) / 2 }
		const after = { x: (anchor.x - next.x) / 5, y: (anchor.y - next.y) / 5 }
		expect(after.x).toBeCloseTo(before.x)
		expect(after.y).toBeCloseTo(before.y)
	})
})

describe('nearestNode', () => {
	const viewport = { zoom: 2, pan: { x: 100, y: 0 } }

	it('Should compare the nodes where they are shown', () => {
		// Shown at (100, 0) and (140, 0)
		const nodes: [string, { x: number, y: number }][] = [['A.md', { x: 0, y: 0 }], ['B.md', { x: 20, y: 0 }]]
		expect(nearestNode({ x: 115, y: 0 }, nodes, viewport)).toBe('A.md')
		expect(nearestNode({ x: 125, y: 0 }, nodes, viewport)).toBe('B.md')
	})

	it('Should give nothing without nodes', () => {
		expect(nearestNode({ x: 0, y: 0 }, [], viewport)).toBe(null)
	})
})

describe('besideNode', () => {
	const box = { width: 100, gap: 10, lift: 40 }

	it('Should go to the right of the node', () => {
		expect(besideNode({ x: 50, y: 200, r: 5 }, box, 500)).toEqual({ x: 65, y: 160 })
	})

	it('Should go to the left when there is no room to the right', () => {
		expect(besideNode({ x: 450, y: 200, r: 5 }, box, 500)).toEqual({ x: 335, y: 160 })
	})

	it('Should stay below the top of the view', () => {
		expect(besideNode({ x: 50, y: 20, r: 5 }, box, 500).y).toBe(10)
	})
})
