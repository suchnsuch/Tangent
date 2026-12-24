import type { Point } from 'common/geometry'
import { distanceToSegment, segmentsCross } from './geometry'
import type { Graph } from './graphTypes'
import { type GraphLayout, LINE_CLEARANCE } from './layoutGraph'

export interface LayoutQuality {
	/** Pairs of links that cross each other. Lower is less tangled. */
	edgeCrossings: number
	/**
	 * For each linked node with `d` links, the share of its `d` closest nodes that it links to, averaged.
	 * Higher means linked notes sit together.
	 */
	neighborhoodPrecision: number
	/**
	 * How far the layout reaches from its center, relative to what its nodes would need if packed
	 * at their usual spacing. Lower is more compact; high values mean a lot of empty space.
	 */
	spread: number
	/** Nodes sitting on a link they aren't part of, which makes them look connected. Should be 0. */
	nodesOnLines: number
}

interface Segment {
	a: Point
	b: Point
	from: string
	to: string
}

function distance(a: Point, b: Point) {
	return Math.hypot(a.x - b.x, a.y - b.y)
}

function median(values: number[]) {
	if (!values.length) return 0
	const sorted = values.slice().sort((a, b) => a - b)
	const middle = Math.floor(sorted.length / 2)
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/**
 * Measures how untangled a layout is. Only linked nodes count, so orphans placed around
 * the graph don't affect the result, except for `nodesOnLines`: an orphan on a line looks
 * connected too. Links in both directions between two nodes count once.
 */
export function measureLayout(graph: Graph, layout: GraphLayout): LayoutQuality {
	const segments = uniqueSegments(graph, layout)
	if (!segments.length) return { edgeCrossings: 0, neighborhoodPrecision: 1, spread: 0, nodesOnLines: 0 }

	const linked = [...new Set(segments.flatMap(s => [s.from, s.to]))]
	const closestDistances: number[] = []
	let precisionTotal = 0
	for (const id of linked) {
		const others = othersByDistance(id, linked, layout)
		closestDistances.push(others[0].d)

		const neighbors = new Set(segments.filter(s => isEndOf(s, id)).map(s => s.from === id ? s.to : s.from))
		const closest = others.slice(0, neighbors.size)
		precisionTotal += closest.filter(c => neighbors.has(c.other)).length / neighbors.size
	}
	const spacing = median(closestDistances) || 1

	return {
		edgeCrossings: countCrossings(segments),
		neighborhoodPrecision: precisionTotal / linked.length,
		spread: reachOf(linked.map(id => layout.get(id))) / (spacing * Math.sqrt(linked.length)),
		nodesOnLines: countNodesOnLines(segments, layout)
	}
}

/** The links between two different placed nodes, once for each pair */
function uniqueSegments(graph: Graph, layout: GraphLayout): Segment[] {
	const segments = new Map<string, Segment>()
	for (const { from, to } of graph.edges) {
		const a = layout.get(from)
		const b = layout.get(to)
		if (!a || !b || from === to) continue
		const key = [from, to].sort().join('\n')
		if (!segments.has(key)) segments.set(key, { a, b, from, to })
	}
	return [...segments.values()]
}

function isEndOf({ from, to }: Segment, id: string) {
	return from === id || to === id
}

/** The other linked nodes, closest first */
function othersByDistance(id: string, linked: string[], layout: GraphLayout) {
	const p = layout.get(id)
	return linked
		.filter(other => other !== id)
		.map(other => ({ other, d: distance(p, layout.get(other)) }))
		.sort((x, y) => x.d - y.d || (x.other < y.other ? -1 : 1))
}

function countCrossings(segments: Segment[]) {
	let count = 0
	segments.forEach((s, i) => {
		for (const t of segments.slice(i + 1)) {
			// Links sharing a node can only meet at that node
			if (isEndOf(t, s.from) || isEndOf(t, s.to)) continue
			if (segmentsCross(s.a, s.b, t.a, t.b)) count++
		}
	})
	return count
}

/** How far points reach from their center */
function reachOf(points: Point[]) {
	const center = {
		x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
		y: points.reduce((sum, p) => sum + p.y, 0) / points.length
	}
	return Math.max(...points.map(p => distance(center, p)))
}

/** Every node counts here, orphans included: any dot on a line looks connected to it */
function countNodesOnLines(segments: Segment[], layout: GraphLayout) {
	return [...layout].filter(([id, p]) => segments.some(s => !isEndOf(s, id)
		&& distanceToSegment(p.x, p.y, s.a, s.b) < LINE_CLEARANCE)).length
}
