import { describe, expect, it } from 'vitest'

import type { Point } from 'common/geometry'
import { type Circle, islandLassos, islandOutline, type IslandShape, type LassoLink, type LassoNode } from './islandOutline'
import { getDocumentationGraph } from './graphTestData'
import { layoutGraph } from './layoutGraph'
import { findIslands } from './navigateGraph'

/** Whether a point is inside an outline drawn with the even-odd rule, so holes count as outside */
function contains(loops: Point[][], x: number, y: number) {
	let inside = false
	for (const loop of loops) {
		for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
			const a = loop[i]
			const b = loop[j]
			if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside
		}
	}
	return inside
}

/** An island of nodes at the given points, linked in order */
function island(points: [number, number][], linkPadding = 6, r = 12): IslandShape {
	const nodes: Circle[] = points.map(([x, y]) => ({ x, y, r }))
	const links: [Point, Point][] = []
	for (let i = 1; i < nodes.length; i++) links.push([nodes[i - 1], nodes[i]])
	return { nodes, links, linkPadding }
}

describe('islandOutline', () => {
	it('Should surround a single node', () => {
		const loops = islandOutline(island([[10, 20]]))
		expect(contains(loops, 10, 20)).toBe(true)
		expect(contains(loops, 20, 20)).toBe(true)
		expect(contains(loops, 24, 20)).toBe(false)
	})

	it('Should contain every node of the island and run along its links', () => {
		const shape = island([[0, 0], [100, 0], [100, 100]])
		const loops = islandOutline(shape)
		for (const node of shape.nodes) expect(contains(loops, node.x, node.y)).toBe(true)
		expect(contains(loops, 50, 0)).toBe(true)
		expect(contains(loops, 100, 50)).toBe(true)
	})

	it('Should leave out a node in the bend of the island', () => {
		// An L-shaped island: its convex hull would take in (40, 60)
		const loops = islandOutline(island([[0, 0], [100, 0], [100, 100]]), [{ x: 40, y: 60, r: 8 }])
		expect(contains(loops, 40, 60)).toBe(false)
		expect(contains(loops, 60, 40)).toBe(false)
	})

	it('Should cut a gap around a node sitting on one of its links', () => {
		const other = { x: 50, y: 0, r: 8 }
		const loops = islandOutline(island([[0, 0], [100, 0]]), [other])
		expect(contains(loops, other.x, other.y)).toBe(false)
		expect(contains(loops, other.x + other.r - 1, other.y)).toBe(false)
		// The island's own nodes stay inside
		expect(contains(loops, 0, 0)).toBe(true)
		expect(contains(loops, 100, 0)).toBe(true)
	})

	it('Should cut a gap around another node next to a single node', () => {
		const loops = islandOutline(island([[0, 0]]), [{ x: 14, y: 0, r: 6 }])
		expect(contains(loops, 14, 0)).toBe(false)
		expect(contains(loops, -5, 0)).toBe(true)
	})

	it('Should take in the space inside a loop of links, with a gap around another node there', () => {
		const shape = island([[0, 0], [100, 0], [100, 100], [0, 100]])
		shape.links.push([shape.nodes[3], shape.nodes[0]])
		expect(contains(islandOutline(shape), 50, 50)).toBe(true)

		const loops = islandOutline(shape, [{ x: 50, y: 50, r: 8 }])
		expect(contains(loops, 50, 50)).toBe(false)
		expect(contains(loops, 30, 50)).toBe(true)
	})

	it('Should ignore nodes that are nowhere near the island', () => {
		const shape = island([[0, 0], [100, 0]])
		expect(islandOutline(shape, [{ x: 500, y: 500, r: 8 }])).toEqual(islandOutline(shape))
	})

})

describe('islandLassos', () => {
	const spacing = { padding: 10, linkPadding: 6, gap: 6 }

	/** The loops of an SVG path made of `M`, `L` and `Z` */
	function loopsOf(path: string): Point[][] {
		return path.split('Z').filter(loop => loop).map(loop => loop.slice(1).split('L').map(point => {
			const [x, y] = point.split(',').map(Number)
			return { x, y }
		}))
	}

	// Island 0 is a link from (0, 0) to (100, 0), with island 1's single node right on it
	const nodes: LassoNode[] = [
		{ island: 0, x: 0, y: 0, r: 4 },
		{ island: 0, x: 100, y: 0, r: 4 },
		{ island: 1, x: 50, y: 0, r: 4 }
	]
	const links: LassoLink[] = [{ island: 0, ends: [{ x: 0, y: 0 }, { x: 100, y: 0 }] }]

	it('Should lasso each island once, the one aimed at last', () => {
		expect(islandLassos(nodes, links, 0, spacing).map(l => [l.island, l.aimed])).toEqual([[1, false], [0, true]])
		expect(islandLassos(nodes, links, 1, spacing).map(l => [l.island, l.aimed])).toEqual([[0, false], [1, true]])
	})

	it('Should keep each lasso around its own nodes and off the other islands\' nodes', () => {
		const [single, linked] = islandLassos(nodes, links, 0, spacing).map(l => loopsOf(l.path))
		expect(contains(linked, 0, 0)).toBe(true)
		expect(contains(linked, 100, 0)).toBe(true)
		expect(contains(linked, 50, 0)).toBe(false)
		expect(contains(single, 50, 0)).toBe(true)
	})

	it('Should lasso every island of the Documentation graph in under half a second', () => {
		// Each island as the graph view lassoes it at a zoom of 1
		const graph = getDocumentationGraph()
		const layout = layoutGraph(graph)
		const islands = findIslands(graph.nodes.map(n => n.id), graph.edges)
		const documentationNodes: LassoNode[] = [...layout].map(([id, p]) => ({ island: islands.get(id), x: p.x, y: p.y, r: 6 }))
		const documentationLinks: LassoLink[] = graph.edges.map(edge => ({
			island: islands.get(edge.from),
			ends: [layout.get(edge.from), layout.get(edge.to)]
		}))

		islandLassos(documentationNodes, documentationLinks, 0, spacing)
		const start = performance.now()
		islandLassos(documentationNodes, documentationLinks, 0, spacing)
		const elapsed = performance.now() - start
		// Lassos are redrawn while Mod is held, so the target is 50ms; a busy machine can miss it, so only half a second fails
		if (elapsed > 50) console.warn(`Lassoing took ${Math.round(elapsed)}ms, over the 50ms target`)
		expect(elapsed).toBeLessThan(500)
	})
})
