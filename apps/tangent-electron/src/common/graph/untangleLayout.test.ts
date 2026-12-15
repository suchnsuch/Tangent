import { describe, expect, it } from 'vitest'

import { ON_LINE_PENALTY } from './LineSearch'
import { linkNodes, type Move, untangleLayout, type UntangleOptions, Untangler } from './untangleLayout'

function positions(points: [number, number][]) {
	return {
		x: Float64Array.from(points, p => p[0]),
		y: Float64Array.from(points, p => p[1])
	}
}

/** An untangler with its nodes, for nodes 0 and up at the given points */
function makeUntangler(neighbors: number[][], points: [number, number][], options: UntangleOptions) {
	const nodes = linkNodes(points.map((_, i) => i), { neighbors, ...positions(points) }, options)
	return { nodes, untangler: new Untangler(nodes, options) }
}

describe('untangleLayout', () => {
	// Hub 0 at the center with 1–3 around it, and a separate link 4–5 passing right through 0–1
	const neighbors = [[1, 2, 3], [0], [0], [0], [5], [4]]
	const tangled = (): [number, number][] => [[0, 0], [10, 0], [-10, 0], [0, 10], [5, -5], [5, 5]]

	it('Should move nodes to spots where their links cross nothing', () => {
		const { x, y } = positions(tangled())
		const crosses = () => {
			// The 0–1 link against the 4–5 link, the only pair that crossed
			const o = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
				Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px))
			return o(x[0], y[0], x[1], y[1], x[4], y[4]) * o(x[0], y[0], x[1], y[1], x[5], y[5]) < 0
				&& o(x[4], y[4], x[5], y[5], x[0], y[0]) * o(x[4], y[4], x[5], y[5], x[1], y[1]) < 0
		}
		expect(crosses()).toBe(true)
		untangleLayout([0, 1, 2, 3, 4, 5], { neighbors, x, y }, { minSpacing: 2, lineClearance: 1 })
		expect(crosses()).toBe(false)
		// Node 1 tucks in between its hub and the link it crossed, the nearest spot that crosses nothing
		expect(x[1]).toBeCloseTo(3)
		expect(y[1]).toBeCloseTo(0)
	})

	it('Should not move nodes whose links cross nothing', () => {
		const { x, y } = positions([[0, 0], [10, 0], [-10, 0], [0, 10], [20, 20], [25, 20]])
		const before = [...x, ...y]
		untangleLayout([0, 1, 2, 3, 4, 5], { neighbors, x, y }, { minSpacing: 2, lineClearance: 1 })
		expect([...x, ...y]).toEqual(before)
	})

	it('Should not move a node onto another', () => {
		// Node 6, a node without links, sits in one of the crossing-free spots node 1 could move to
		const crowdedNeighbors = [...neighbors, []]
		const points: [number, number][] = [...tangled(), [0, -10]]
		const { x, y } = positions(points)
		untangleLayout([0, 1, 2, 3, 4, 5, 6], { neighbors: crowdedNeighbors, x, y }, { minSpacing: 20, lineClearance: 1 })
		for (let i = 0; i < 7; i++) {
			for (let j = i + 1; j < 7; j++) {
				const before = Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1])
				const after = Math.hypot(x[i] - x[j], y[i] - y[j])
				// Any move keeps at least the minimum spacing, unless the pair was already closer
				if (after !== before) expect(after).toBeGreaterThanOrEqual(Math.min(20, before))
			}
		}
	})

	describe('Placing nodes', () => {
		// Hub 0 with links along the x axis, new leaf 3, and unlinked 4 and 5 widening the outline
		const placing = [[1, 2, 3], [0], [0], [0], [], []]
		const options = { minSpacing: 2, lineClearance: 1, movable: new Set([3]), placeDistance: 10 }

		it('Should move a node being placed to the given distance from its hub, even when its spot is fine', () => {
			const start: [number, number][] = [[0, 0], [10, 0], [-10, 0], [0, 12], [0, 30], [0, -30]]
			const kept = positions(start)
			untangleLayout([0, 1, 2, 3, 4, 5], { neighbors: placing, ...kept }, options)
			expect([kept.x[3], kept.y[3]]).toEqual([0, 12])

			const placed = positions(start)
			untangleLayout([0, 1, 2, 3, 4, 5], { neighbors: placing, ...placed }, { ...options, place: new Set([3]) })
			expect([placed.x[3], placed.y[3]]).toEqual([0, 10])
		})
	})
})

describe('Untangler', () => {
	describe('scoreAt', () => {
		// Node 0 links to 1, across the links 2–3 and 4–5 and over node 6
		const neighbors = [[1], [0], [3], [2], [5], [4], []]
		const points: [number, number][] = [[0, 0], [40, 0], [10, -10], [10, 10], [20, -10], [20, 10], [30, 0]]
		const { untangler, nodes } = makeUntangler(neighbors, points, { minSpacing: 2, lineClearance: 1 })

		it('Should count lines sat on or covered, then crossings', () => {
			expect(untangler.scoreAt(nodes[0], { x: 0, y: 0 })).toBe(ON_LINE_PENALTY + 2)
			// On the 2–3 link, so only the 4–5 link and node 6 are between it and node 1
			expect(untangler.scoreAt(nodes[0], { x: 10, y: 0 })).toBe(ON_LINE_PENALTY * 2 + 1)
		})

		it('Should stop once it reaches the limit', () => {
			expect(untangler.scoreAt(nodes[0], { x: 10, y: 0 }, 1)).toBe(ON_LINE_PENALTY)
			expect(untangler.scoreAt(nodes[0], { x: 0, y: 0 }, ON_LINE_PENALTY + 1)).toBe(ON_LINE_PENALTY + 1)
		})
	})

	describe('widenTriangles', () => {
		// Hub 0 links to 1, 2 and 3, and 1–2 are linked too. The hub's link to 3 crosses the 1–2 link.
		const neighbors = [[1, 2, 3], [0, 2], [0, 1], [0], [], []]
		const triangle = (): [number, number][] => [[0, 0], [10, 3], [-10, 3], [0, 5]]
		const options = { minSpacing: 2, lineClearance: 1 }

		it('Should push the pair out and pull the crossing spoke in', () => {
			// Unlinked 4 and 5 widen the outline, so the pair has room to move out
			const { untangler, nodes } = makeUntangler(neighbors, [...triangle(), [30, 0], [-30, 0]], options)
			untangler.widenTriangles()
			// The 1–2 link is 3 from the hub; the spoke shortens to 4, so the pair moves out by (4 + 2) / 3
			expect(nodes.slice(1, 4).map(n => [n.x, n.y])).toEqual([[20, 6], [-20, 6], [0, 4]])
		})

		it('Should log each move with where the node was and its links', () => {
			const { untangler, nodes } = makeUntangler(neighbors, [...triangle(), [30, 0], [-30, 0]], options)
			untangler.widenTriangles()
			expect(untangler.moveLog).toEqual([
				{ node: nodes[1], x: 10, y: 3, ends: [{ x: 0, y: 0 }, { x: -10, y: 3 }] },
				{ node: nodes[2], x: -10, y: 3, ends: [{ x: 0, y: 0 }, { x: 10, y: 3 }] },
				{ node: nodes[3], x: 0, y: 5, ends: [{ x: 0, y: 0 }] }
			])
		})

		it('Should leave the triangle when the pair would leave the outline', () => {
			const { untangler, nodes } = makeUntangler(neighbors, triangle(), options)
			untangler.widenTriangles()
			expect(nodes.map(n => [n.x, n.y])).toEqual(triangle())
			expect(untangler.moveLog).toEqual([])
		})
	})

	describe('affects', () => {
		// Leaf 1 hangs off hub 0; 2–3 are a linked pair far away
		const neighbors = [[1], [0], [3], [2]]
		const points: [number, number][] = [[0, 0], [10, 0], [100, 100], [110, 100]]
		const { untangler, nodes } = makeUntangler(neighbors, points, { minSpacing: 2, lineClearance: 1 })
		const [hub, leaf, moving] = nodes
		const area = untangler.searchArea(leaf, 10)
		const moveOf2 = (fromX: number, fromY: number): Move => ({ node: moving, x: fromX, y: fromY, ends: [{ x: 110, y: 100 }] })

		it('Should search around the center of the node\'s neighbors', () => {
			expect(area).toMatchObject({ x: 0, y: 0, radius: 15 })
		})

		it('Should ignore a move that stays far from the area', () => {
			expect(untangler.affects(moveOf2(120, 120), leaf, area)).toBe(false)
		})

		it('Should count a move away from inside the area', () => {
			expect(untangler.affects(moveOf2(5, 5), leaf, area)).toBe(true)
		})

		it('Should count a move whose old link passed through the area', () => {
			const crossingLink: Move = { node: moving, x: -50, y: 0, ends: [{ x: 50, y: 0 }] }
			expect(untangler.affects(crossingLink, leaf, area)).toBe(true)
		})

		it('Should count a move of the node or its neighbors', () => {
			expect(untangler.affects({ node: hub, x: 500, y: 500, ends: [] }, leaf, area)).toBe(true)
			expect(untangler.affects({ node: leaf, x: 500, y: 500, ends: [] }, leaf, area)).toBe(true)
		})
	})
})
