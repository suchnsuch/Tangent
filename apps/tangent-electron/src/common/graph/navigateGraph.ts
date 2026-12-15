import type { Point } from 'common/geometry'
import type { GraphEdge } from './graphTypes'
import type { GraphLayout } from './layoutGraph'

/** Neighbors further than this from the requested direction (cos 60°) are never chosen */
const MIN_ALIGNMENT = .5
/** Anything in front of the node, i.e. less than 90° from the direction */
const IN_FRONT = Number.MIN_VALUE

export const arrowDirections: { [key: string]: Point } = {
	ArrowUp: { x: 0, y: -1 },
	ArrowDown: { x: 0, y: 1 },
	ArrowLeft: { x: -1, y: 0 },
	ArrowRight: { x: 1, y: 0 }
}

/**
 * Which island each node belongs to: nodes connected through links, in either direction, share an
 * island, and a node without links is an island of its own
 * @returns An island number for each node, the same for nodes in the same island
 */
export function findIslands(ids: string[], edges: GraphEdge[]): Map<string, number> {
	const linked = new Map<string, string[]>(ids.map(id => [id, []]))
	for (const edge of edges) {
		linked.get(edge.from)?.push(edge.to)
		linked.get(edge.to)?.push(edge.from)
	}

	const islands = new Map<string, number>()
	let island = 0
	for (const id of ids) {
		if (islands.has(id)) continue
		for (const member of connectedTo(id, linked)) islands.set(member, island)
		island++
	}
	return islands
}

/** Every node that can be reached from a node, itself included */
function connectedTo(id: string, linked: Map<string, string[]>) {
	// Nodes added while going over the set are visited too
	const found = new Set([id])
	for (const node of found) {
		for (const next of linked.get(node)) {
			if (linked.has(next)) found.add(next)
		}
	}
	return found
}

/** The nodes a node is linked to, in either direction */
export function neighborsOf(edges: GraphEdge[], id: string): string[] {
	const result = new Set<string>()
	for (const edge of edges) {
		if (edge.from === id && edge.to !== id) result.add(edge.to)
		else if (edge.to === id && edge.from !== id) result.add(edge.from)
	}
	return [...result]
}

/** Which way to look for a node */
interface Heading {
	/** A unit vector */
	direction: Point
	/** The cosine of the widest angle from the direction a node may be at */
	minAlignment: number
}

/** The node among `ids` that best continues from a node, with the lowest `headingScore` */
function bestInDirection(ids: Iterable<string>, layout: GraphLayout, fromId: string, heading: Heading): string {
	const from = layout.get(fromId)
	if (!from) return null

	const [best] = [...ids]
		.filter(id => layout.has(id))
		.map(id => ({ id, score: headingScore(from, layout.get(id), heading) }))
		.filter(({ score }) => score < Infinity)
		.sort((a, b) => a.score - b.score || (a.id < b.id ? -1 : 1))
	return best?.id ?? null
}

/** How far away a point is, with being off-axis counting like being further away; `Infinity` when it's outside the angle */
function headingScore(from: Point, to: Point, { direction, minAlignment }: Heading) {
	const dx = to.x - from.x
	const dy = to.y - from.y
	const distance = Math.sqrt(dx * dx + dy * dy)
	if (distance === 0) return Infinity
	const alignment = (dx * direction.x + dy * direction.y) / distance
	return alignment < minAlignment ? Infinity : distance / (alignment * alignment)
}

/**
 * Picks the connected neighbor that best continues in a direction from a node:
 * the closest one, favoring those most in line with the direction.
 * @param direction A unit vector, e.g. from `arrowDirections`
 * @returns The neighbor's id, or null if no neighbor lies in that direction
 */
export function neighborInDirection(edges: GraphEdge[], layout: GraphLayout, fromId: string, direction: Point): string {
	return bestInDirection(neighborsOf(edges, fromId), layout, fromId, { direction, minAlignment: MIN_ALIGNMENT })
}

/**
 * Picks the node among `ids` that is nearest in a direction from a node, looking at everything
 * on that side of it rather than only close to the direction. Stepping from node to node this way
 * reaches nodes that `neighborInDirection` never picks, because a closer or better-aligned one wins.
 * @param direction A unit vector, e.g. from `arrowDirections`
 * @returns The node's id, or null if none lies on that side
 */
export function nearestInDirection(ids: Iterable<string>, layout: GraphLayout, fromId: string, direction: Point): string {
	return bestInDirection(ids, layout, fromId, { direction, minAlignment: IN_FRONT })
}
