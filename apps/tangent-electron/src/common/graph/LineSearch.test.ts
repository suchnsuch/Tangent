import { describe, expect, it } from 'vitest'

import LineSearch, { type Line, ON_LINE_PENALTY, type SearchArea } from './LineSearch'

describe('LineSearch', () => {
	// The node starts at the origin and is searched along the x axis. Its neighbor is above, a link
	// stands upright at x = 10, and another node sits on the line there.
	const node = { x: 0, y: 0 }
	const neighbor = { x: 0, y: -20 }
	const link = { a: { x: 10, y: -5 }, b: { x: 10, y: 5 } }
	const other = { x: 10, y: 0 }
	const search = new LineSearch({
		minSpacing: 4,
		lineClearance: 2,
		outline: { x: 0, y: 0, radius2: 100 * 100 }
	})

	function bestFrom(start: number, around: Partial<SearchArea>, preferredDistance: number = 0) {
		const area: SearchArea = { x: 0, y: 0, radius: 50, nodes: [], links: [], cones: [], shadows: [], ...around }
		const line: Line = { x: start, y: 0, dx: 1, dy: 0, preferredDistance }
		return search.bestOnLine(node, area, line)
	}

	it('Should stay put on an empty line', () => {
		expect(bestFrom(10, {}, null)).toEqual({ x: 0, y: 0, score: 0, move: 0 })
	})

	it('Should take the side nearest the node at a preferred distance', () => {
		expect(bestFrom(10, {}, 15)).toMatchObject({ x: -5, score: 0 })
	})

	it('Should find nothing on a line outside the area', () => {
		expect(search.bestOnLine(node, {
			x: 0, y: 80, radius: 10, nodes: [], links: [], cones: [], shadows: []
		}, { x: 0, y: 0, dx: 1, dy: 0, preferredDistance: null })).toBe(null)
	})

	it('Should keep the minimum spacing from other nodes', () => {
		// 4 from the node, plus the margin kept inside the stretch
		expect(bestFrom(9, { nodes: [other] }).x).toBeCloseTo(5)
	})

	it('Should find nothing when every spot is too close to another node', () => {
		expect(bestFrom(10, { x: 10, radius: 3, nodes: [other] })).toBe(null)
	})

	it('Should keep clear of links', () => {
		expect(bestFrom(9, { links: [link] })).toMatchObject({ score: 0 })
		expect(bestFrom(9, { links: [link] }).x).toBeCloseTo(7)
	})

	it('Should count sitting on a link when there is nowhere else', () => {
		expect(bestFrom(10, { x: 10, radius: 1, links: [link] }).score).toBe(ON_LINE_PENALTY)
	})

	it('Should keep its own links off other nodes', () => {
		// Seen from the neighbor, a node at (10, -5) covers the line around x = 40 / 3
		expect(bestFrom(13, { x: 13, radius: 1, cones: [{ neighbor, node: link.a }] }).score).toBe(ON_LINE_PENALTY)
		const { x: spot, score } = bestFrom(13, { cones: [{ neighbor, node: link.a }] })
		expect(score).toBe(0)
		expect(spot).toBeLessThan(13)
	})

	it('Should avoid crossing other links', () => {
		// Seen from the neighbor, the link casts a shadow from x = 10 to 40 / 3 on the line
		expect(bestFrom(11, { x: 11.5, radius: 1, shadows: [{ neighbor, link }] }).score).toBe(1)
		const spot = bestFrom(11, { shadows: [{ neighbor, link }] })
		expect(spot.score).toBe(0)
		expect(spot.x).toBeCloseTo(9)
	})
})
