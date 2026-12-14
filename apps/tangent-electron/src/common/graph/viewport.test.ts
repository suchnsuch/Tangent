import { describe, expect, it } from 'vitest'

import { centerPoints, fitPoints, zoomAround } from './viewport'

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
