import { describe, expect, it } from 'vitest'

import { makeGraph } from './graphTestData'
import type { Graph } from './graphTypes'
import { type GraphLayout, layoutGraph } from './layoutGraph'
import { measureLayout } from './layoutQuality'
import linksByNode from './layoutQualityGraph.json'

function layoutOf(points: { [id: string]: [number, number] }): GraphLayout {
	return new Map(Object.entries(points).map(([id, [x, y]]) => [id, { x, y }]))
}

describe('measureLayout', () => {
	// A square A–B–C–D with its two diagonals as links
	const square = makeGraph(['A.md', 'B.md', 'C.md', 'D.md'], [['A.md', 'C.md'], ['B.md', 'D.md']])

	it('Should count links that cross', () => {
		const crossed = layoutOf({ 'A.md': [0, 0], 'B.md': [10, 0], 'C.md': [10, 10], 'D.md': [0, 10] })
		expect(measureLayout(square, crossed).edgeCrossings).toBe(1)

		const untangled = layoutOf({ 'A.md': [0, 0], 'C.md': [0, 10], 'B.md': [10, 0], 'D.md': [10, 10] })
		expect(measureLayout(square, untangled).edgeCrossings).toBe(0)
	})

	it('Should not count links meeting at a shared note', () => {
		const star = makeGraph(['Hub.md', 'A.md', 'B.md'], [['Hub.md', 'A.md'], ['Hub.md', 'B.md']])
		const layout = layoutOf({ 'Hub.md': [0, 0], 'A.md': [10, 0], 'B.md': [0, 10] })
		expect(measureLayout(star, layout).edgeCrossings).toBe(0)
	})

	it('Should score linked notes sitting together as precise', () => {
		const pairs = makeGraph(['A.md', 'B.md', 'C.md', 'D.md'], [['A.md', 'B.md'], ['C.md', 'D.md']])
		const together = layoutOf({ 'A.md': [0, 0], 'B.md': [1, 0], 'C.md': [10, 0], 'D.md': [11, 0] })
		const apart = layoutOf({ 'A.md': [0, 0], 'C.md': [1, 0], 'B.md': [10, 0], 'D.md': [11, 0] })
		expect(measureLayout(pairs, together).neighborhoodPrecision).toBe(1)
		expect(measureLayout(pairs, apart).neighborhoodPrecision).toBe(0)
	})

	it('Should score empty space as spread out', () => {
		const chain = makeGraph(['A.md', 'B.md', 'C.md', 'D.md'], [['A.md', 'B.md'], ['B.md', 'C.md'], ['C.md', 'D.md']])
		const packed = layoutOf({ 'A.md': [0, 0], 'B.md': [1, 0], 'C.md': [1, 1], 'D.md': [0, 1] })
		const stretched = layoutOf({ 'A.md': [0, 0], 'B.md': [1, 0], 'C.md': [20, 0], 'D.md': [21, 0] })
		expect(measureLayout(chain, packed).spread).toBeLessThan(measureLayout(chain, stretched).spread)
	})

	it('Should ignore orphans', () => {
		const graph = makeGraph(['A.md', 'B.md', 'Orphan.md'], [['A.md', 'B.md']])
		const near = layoutOf({ 'A.md': [0, 0], 'B.md': [1, 0], 'Orphan.md': [.5, 0] })
		expect(measureLayout(graph, near).neighborhoodPrecision).toBe(1)
	})

	it('Should count nodes sitting on a link they aren\'t part of, orphans included', () => {
		const graph = makeGraph(['A.md', 'B.md', 'C.md', 'Orphan.md'], [['A.md', 'B.md']])
		const onLine = layoutOf({ 'A.md': [0, 0], 'B.md': [100, 0], 'C.md': [30, 2], 'Orphan.md': [60, -1] })
		expect(measureLayout(graph, onLine).nodesOnLines).toBe(2)

		const clear = layoutOf({ 'A.md': [0, 0], 'B.md': [100, 0], 'C.md': [30, 20], 'Orphan.md': [60, -20] })
		expect(measureLayout(graph, clear).nodesOnLines).toBe(0)
	})
})

describe('Documentation layout quality', () => {
	it('Should untangle the Documentation layout compared with the untuned baseline', () => {
		const { graph, layout } = snapshotLayout()
		const quality = measureLayout(graph, layout)
		// Tuning removed about 28% of the crossings and grouped linked notes more closely,
		// without spreading the layout out. The margins leave room for small changes to the layout.
		expect(quality.edgeCrossings).toBeLessThanOrEqual(BASELINE.edgeCrossings * .8)
		expect(quality.neighborhoodPrecision).toBeGreaterThanOrEqual(.22)
		expect(quality.spread).toBeLessThanOrEqual(BASELINE.spread)
		// Link length relative to node spacing isn't checked: untangling moves nodes into free spots,
		// which shrinks the typical spacing and so raises it without any link actually getting longer
	})

	it('Should move a leaf that crosses a link to a free spot when there is one', () => {
		// The case that showed the untangling missed free spots: this leaf crossed one
		// link although a spot next to its hub crossed none
		const { graph, layout } = snapshotLayout()
		const leaf = [...layout.keys()].find(id => id.endsWith('/v0.5.0-alpha.3.md'))
		const leafLinks = graph.edges.filter(e => e.from === leaf || e.to === leaf)
		expect(leafLinks.map(e => e.from === leaf ? e.to : e.from)).toEqual(['Formatting/Front Matter.md'])

		const withoutLeaf = { ...graph, edges: graph.edges.filter(e => !leafLinks.includes(e)) }
		const leafCrossings = measureLayout(graph, layout).edgeCrossings - measureLayout(withoutLeaf, layout).edgeCrossings
		expect(leafCrossings).toBe(0)
	})
})

let cachedLayout: { graph: Graph, layout: GraphLayout } = null

/**
 * The fresh layout of a snapshot of the `Documentation/` graph, computed once as it takes a while.
 * A snapshot, as the live folder would change the measures without the layout changing.
 */
function snapshotLayout() {
	if (!cachedLayout) {
		const graph = makeGraph(
			Object.keys(linksByNode),
			Object.entries(linksByNode).flatMap(([from, links]) => links.map((to): [string, string] => [from, to]))
		)
		cachedLayout = { graph, layout: layoutGraph(graph) }
	}
	return cachedLayout
}

// The fresh layout of the snapshot before tuning
const BASELINE = {
	edgeCrossings: 2045,
	neighborhoodPrecision: .153,
	spread: 1.4
}
