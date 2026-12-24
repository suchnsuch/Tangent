import { Point } from 'common/geometry'
import { cross, distanceToSegment, segmentDistance, segmentsCross } from './geometry'
import LineSearch, { FORBIDDEN, isBetterSpot, type Line, ON_LINE_PENALTY, type SearchArea, type SearchLimits, type Spot } from './LineSearch'

// How far a pair of a hub's neighbors may be pushed out from the hub to clear a crossing
const MAX_WIDEN_FACTOR = 3
// Lines searched through a node's current spot
const LINES_THROUGH_NODE = 8
// Every link multiplies the cost of searching a line, and hubs rarely find a better spot as moving
// them drags all their links along, so nodes with this many links get only the fewest lines
const HUB_LINKS = 8
const MIN_LINES = 4
// Lines searched through a leaf's hub: enough to find narrow gaps between the links around it.
// Fewer missed free spots in tests on `Documentation/`.
const LINES_THROUGH_HUB = 128
// Lines searched through the center of the neighbors of a node with two links, halved for every
// further doubling of its links. Twice as many made no measurable difference but took a third longer.
const LINES_THROUGH_CENTER = 32
// How far from the center of its neighbors a node is searched, relative to its current distance.
// Free spots further out only make its links longer.
const SEARCH_REACH = 1.5

/** A node being untangled, at its current position */
export interface UntangleNode extends Point {
	index: number
	/** The nodes it's linked to, by ascending index */
	linked: UntangleNode[]
	movable: boolean
	/** Whether it has yet to be placed, so where it is now doesn't count */
	unplaced: boolean
}

interface Link {
	a: UntangleNode
	b: UntangleNode
}

/** The area a node is searched in, with what's needed to score any spot there exactly */
interface NodeSearchArea extends SearchArea {
	/** How many times the node's links pass over another node wherever it is, as that's right by its neighbor */
	alwaysCovered: number
}

/** A node's position and the far ends of its links at some moment, e.g. just before it moved */
export interface Move extends Point {
	node: UntangleNode
	ends: Point[]
}

/** The graph to untangle, by node index. Nodes are moved by writing to `x` and `y`. */
export interface UntangleGraph {
	/** Each node's linked nodes */
	neighbors: number[][]
	x: Float64Array
	y: Float64Array
}

export interface UntangleOptions {
	/** How many times to go over every node */
	passes?: number
	/** Nodes may not be moved closer than this to any other node */
	minSpacing: number
	/** How close a node may be to a link it isn't part of */
	lineClearance: number
	/** The nodes that may move; all of `nodes` when not given */
	movable?: Set<number>
	/**
	 * Nodes to place rather than improve, e.g. new ones: each is searched even when its spot is
	 * fine, moves to the best spot found wherever it starts, and may move from then on
	 */
	place?: Set<number>
	/** How far from its neighbor a placed node with a single link would rather be */
	placeDistance?: number
}

/**
 * Moves nodes so that no node sits on a link it isn't part of, and links cross each other less,
 * after Radermacher, Reichard, Rutter and Wagner's vertex movement. Each node is searched along
 * lines through its spot and through the center of its neighbors, and moves to the best spot
 * found: first avoiding lines and keeping its own links off other nodes, then with the fewest
 * crossings. A node only moves when that is strictly better, the new spot isn't crowded, and it
 * stays within the nodes' current outline. Nodes are visited from fewest links to most, in a fixed
 * order, so the result is deterministic.
 * @param indices The nodes to consider, e.g. one island
 */
export function untangleLayout(indices: number[], graph: UntangleGraph, options: UntangleOptions) {
	const nodes = linkNodes(indices, graph, options)
	new Untangler(nodes, options).run()
	for (const node of nodes) {
		graph.x[node.index] = node.x
		graph.y[node.index] = node.y
	}
}

/** The nodes to untangle, linked to each other. Links to any other nodes are left out. */
export function linkNodes(indices: number[], { neighbors, x, y }: UntangleGraph, { movable, place }: UntangleOptions): UntangleNode[] {
	const nodes = new Map(indices.map(index => [index, {
		x: x[index],
		y: y[index],
		index,
		linked: [],
		movable: movable?.has(index) ?? true,
		unplaced: place?.has(index) ?? false
	} as UntangleNode]))
	for (const node of nodes.values()) {
		node.linked = neighbors[node.index].map(n => nodes.get(n)).filter(n => n)
	}
	return [...nodes.values()]
}

/** Every link within some nodes, once */
function linksWithin(nodes: UntangleNode[]): Link[] {
	const members = new Set(nodes)
	return nodes.flatMap(a => a.linked
		.filter(b => a.index < b.index && members.has(b))
		.map(b => ({ a, b })))
}

function isEndOf({ a, b }: Link, node: UntangleNode) {
	return a === node || b === node
}

/** The center of some nodes, e.g. a node's neighbors */
function centerOf(nodes: Point[]): Point {
	let x = 0
	let y = 0
	for (const node of nodes) {
		x += node.x
		y += node.y
	}
	return { x: x / nodes.length, y: y / nodes.length }
}

const directionCache = new Map<number, [number, number][]>()

/**
 * `count` unit vectors evenly spread over half a turn, where `count` is a power of two.
 * They're built by halving angles with only arithmetic and square roots, so they are the same everywhere.
 */
function directions(count: number): [number, number][] {
	let result = directionCache.get(count)
	if (result) return result

	let spread: [number, number][] = [[1, 0], [0, 1], [-1, 0]]
	while (spread.length - 1 < count) {
		const next: [number, number][] = []
		for (let i = 0; i < spread.length - 1; i++) {
			const [ax, ay] = spread[i]
			const [bx, by] = spread[i + 1]
			const length = Math.sqrt((ax + bx) * (ax + bx) + (ay + by) * (ay + by))
			next.push(spread[i], [(ax + bx) / length, (ay + by) / length])
		}
		next.push(spread[spread.length - 1])
		spread = next
	}
	// The last direction is the first one reversed, which gives the same line
	result = spread.slice(0, count)
	directionCache.set(count, result)
	return result
}

/** `count` lines through a point, evenly spread */
function linesThrough({ x, y }: Point, count: number, preferredDistance: number): Line[] {
	return directions(count).map(([dx, dy]) => ({ x, y, dx, dy, preferredDistance }))
}

/** How many lines to search through the center of a node's neighbors */
function linesThroughCenter({ linked }: UntangleNode) {
	if (linked.length === 1) return LINES_THROUGH_HUB
	let count = LINES_THROUGH_CENTER
	for (let links = linked.length >> 1; links > 1 && count > MIN_LINES; links >>= 1) count >>= 1
	return count
}

/** How many lines to search through a node's current spot */
function linesThroughNode({ linked }: UntangleNode) {
	// A leaf's lines through its hub already pass through its own spot
	if (linked.length === 1) return 0
	return linked.length < HUB_LINKS ? LINES_THROUGH_NODE : MIN_LINES
}

/**
 * The state of one `untangleLayout` run.
 * Exported for its tests; use `untangleLayout`.
 */
export class Untangler {
	private readonly nodes: UntangleNode[]
	private readonly options: UntangleOptions
	/** Every link within the nodes, once */
	private readonly links: Link[]
	// Moves stay within the current outline of the nodes, so untangling doesn't loosen the layout
	private readonly outline: SearchLimits['outline']
	private readonly lineSearch: LineSearch

	/**
	 * Nodes with the fewest links first: they are the cheapest to move, disturb the fewest links,
	 * and moving them out of the way can open up spots for the rest
	 */
	private readonly order: UntangleNode[]

	// Every move so far, and where each node was last searched, so that a node is only searched
	// again once something that could change its score has moved
	readonly moveLog: Move[] = []
	private readonly lastSearch = new Map<UntangleNode, { area: SearchArea, moveCount: number }>()

	// Scores of nodes where they are, and the length of the move log they were worked out at
	private readonly scores = new Map<UntangleNode, number>()
	private scoredAtMove = 0

	constructor(nodes: UntangleNode[], options: UntangleOptions) {
		this.nodes = nodes
		this.options = options
		this.links = linksWithin(nodes)

		const center = centerOf(nodes)
		const radius2 = nodes.reduce((reach, node) => Math.max(reach, Point.squareDistance(node, center)), 0)
		this.outline = { ...center, radius2 }
		this.lineSearch = new LineSearch({
			minSpacing: options.minSpacing,
			lineClearance: options.lineClearance,
			outline: this.outline
		})

		this.order = [...nodes].sort((a, b) => a.linked.length - b.linked.length || a.index - b.index)
	}

	run() {
		this.relaxNodes(this.options.passes ?? 2)
		this.widenTriangles()
		// Widening can open up better spots for single nodes
		this.relaxNodes(1)
	}

	/**
	 * How bad a spot is for a node: lines it would sit on or cover, then crossings.
	 * Stops counting once the score reaches `limit`, as the spot can't be chosen then.
	 */
	scoreAt(node: UntangleNode, spot: Point, limit = Infinity) {
		const maxOnLines = Math.ceil(limit / ON_LINE_PENALTY)
		let onLines = this.countLinksUnder(node, spot, maxOnLines)
		if (onLines < maxOnLines) onLines += this.countNodesUnderLinks(node, spot, maxOnLines - onLines)

		const score = onLines * ON_LINE_PENALTY
		if (score >= limit) return score
		return score + this.countCrossings(node, spot, limit - score)
	}

	/** The same as `scoreAt` for a spot in an area, where only what's near the area has to be checked */
	private scoreWithin(area: NodeSearchArea, spot: Point, limit: number) {
		let score = this.countOnLinesWithin(area, spot, Math.ceil(limit / ON_LINE_PENALTY)) * ON_LINE_PENALTY
		for (const { neighbor, link } of area.shadows) {
			if (score >= limit) break
			if (segmentsCross(spot, neighbor, link.a, link.b)) score++
		}
		return score
	}

	/** How many lines a spot in an area would sit on or cover, counting no further than `max` */
	private countOnLinesWithin(area: NodeSearchArea, spot: Point, max: number) {
		const { lineClearance } = this.options
		let count = area.alwaysCovered
		for (const { a, b } of area.links) {
			if (count >= max) return count
			if (distanceToSegment(spot.x, spot.y, a, b) < lineClearance) count++
		}
		for (const { neighbor, node } of area.cones) {
			if (count >= max) return count
			if (distanceToSegment(node.x, node.y, spot, neighbor) < lineClearance) count++
		}
		return count
	}

	/** How many links a node would sit on, counting no further than `max` */
	private countLinksUnder(node: UntangleNode, spot: Point, max: number) {
		const { lineClearance } = this.options
		let count = 0
		for (const link of this.links) {
			if (isEndOf(link, node)) continue
			if (distanceToSegment(spot.x, spot.y, link.a, link.b) < lineClearance && ++count >= max) break
		}
		return count
	}

	/** How many times a node's own links would pass over another node, counting no further than `max` */
	private countNodesUnderLinks(node: UntangleNode, spot: Point, max: number) {
		const { lineClearance } = this.options
		let count = 0
		for (const neighbor of node.linked) {
			for (const other of this.nodes) {
				if (other === node || other === neighbor) continue
				if (distanceToSegment(other.x, other.y, spot, neighbor) < lineClearance && ++count >= max) return count
			}
		}
		return count
	}

	/** How many times a node's own links would cross another link, counting no further than `max` */
	private countCrossings(node: UntangleNode, spot: Point, max: number) {
		let count = 0
		for (const neighbor of node.linked) {
			for (const link of this.links) {
				// Links sharing a node can only meet at that node
				if (isEndOf(link, node) || isEndOf(link, neighbor)) continue
				if (segmentsCross(spot, neighbor, link.a, link.b) && ++count >= max) return count
			}
		}
		return count
	}

	/** Whether a spot is inside the outline and far enough from every other node */
	private isFree(node: UntangleNode, spot: Point) {
		const minSpacing2 = this.options.minSpacing * this.options.minSpacing
		return Point.squareDistance(spot, this.outline) <= this.outline.radius2
			&& this.nodes.every(other => other === node || Point.squareDistance(other, spot) >= minSpacing2)
	}

	/** Moves single nodes to better spots, over up to `count` passes */
	relaxNodes(count: number) {
		for (let pass = 0; pass < count; pass++) {
			if (!this.relaxPass()) break
		}
	}

	private relaxPass() {
		let moved = false
		for (const node of this.order) {
			if (node.movable && node.linked.length && this.relaxNode(node)) moved = true
		}
		return moved
	}

	/**
	 * Moves a node to the best spot around it, if there's one better than where it is
	 * @returns Whether it moved
	 */
	private relaxNode(node: UntangleNode) {
		// A node being placed takes the best spot found, as its starting spot doesn't count
		const score = node.unplaced ? FORBIDDEN : this.currentScore(node)
		if (!node.unplaced && !this.isWorthSearching(node, score)) return false

		const preferred = this.preferredDistance(node)
		const area = this.searchArea(node, node.unplaced ? preferred : Point.distance(node, centerOf(node.linked)))
		const lines = [
			...linesThrough(node, linesThroughNode(node), null),
			...linesThrough(area, linesThroughCenter(node), preferred)
		]
		const best = this.bestSpot(node, area, lines, score)
		node.unplaced = false

		const moved = best.x !== node.x || best.y !== node.y
		if (moved) {
			this.moveLog.push(this.placeOf(node))
			node.x = best.x
			node.y = best.y
		}
		this.lastSearch.set(node, { area, moveCount: this.moveLog.length })
		return moved
	}

	/** Whether searching for a better spot for a node can find one */
	private isWorthSearching(node: UntangleNode, score: number) {
		if (score === 0) return false
		// Moving a hub drags all its links along, so it rarely crosses fewer; it's only worth
		// searching for one sitting on a line or with its links over other nodes
		if (node.linked.length >= HUB_LINKS && score < ON_LINE_PENALTY) return false
		// Searching again finds the same spot unless something near the area has moved since
		const last = this.lastSearch.get(node)
		return !last || this.moveLog.slice(last.moveCount).some(move => this.affects(move, node, last.area))
	}

	/**
	 * How far from the center of its neighbors a node would rather be, or null for wherever is closest.
	 * A leaf would rather circle its hub than hug it; a node with more links, being placed, sits among them.
	 */
	private preferredDistance(node: UntangleNode) {
		if (node.linked.length > 1) return node.unplaced ? 0 : null
		return node.unplaced ? this.options.placeDistance : Point.distance(node, centerOf(node.linked))
	}

	/** The best free spot along some lines, or the node's own spot when none has a better score than it */
	private bestSpot(node: UntangleNode, area: NodeSearchArea, lines: Line[], score: number) {
		let best: Spot = { x: node.x, y: node.y, score, move: Infinity }
		for (const line of lines) {
			// Nothing beats a spot without crossings except another one closer by
			if (best.score === 0 && squareDistanceToLine(node, line) > best.move) continue
			const spot = this.freeSpotOn(line, node, area, best.score)
			if (spot && spot.score < score && isBetterSpot(spot, best)) best = spot
		}
		return best
	}

	/** The best free spot on a line with its exact score, or null when there is none within the limit */
	private freeSpotOn(line: Line, node: UntangleNode, area: NodeSearchArea, limit: number) {
		const spot = this.lineSearch.bestOnLine(node, area, line, limit)
		// The line search approximates the regions near nodes and links, so check the spot exactly
		if (!spot || spot.score > limit || !this.isFree(node, spot)) return null
		spot.score = this.scoreWithin(area, spot, limit + 1)
		return spot
	}

	/**
	 * The area a node is searched in, around the center of its neighbors, and the nodes and links
	 * that can affect its score there. Everything else is left out of the search along each line.
	 * @param reach How far from the center the node is, or would rather be
	 */
	searchArea(node: UntangleNode, reach: number): NodeSearchArea {
		const center = centerOf(node.linked)
		const farthest2 = node.linked.reduce((farthest, n) => Math.max(farthest, Point.squareDistance(n, center)), 0)
		const radius = Math.max(SEARCH_REACH * reach, Math.sqrt(farthest2), this.options.minSpacing * 2)
		const area: NodeSearchArea = { ...center, radius, nodes: [], links: [], cones: [], shadows: [], alwaysCovered: 0 }

		this.addNodesNear(area, node)
		this.addLinksNear(area, node)
		return area
	}

	// Everything from a neighbor to a spot in the area lies within its radius of the line from
	// that neighbor to the center, so only what comes that close can matter

	private addNodesNear(area: NodeSearchArea, node: UntangleNode) {
		const reach2 = (area.radius + this.options.minSpacing) ** 2
		const clearance2 = this.options.lineClearance ** 2
		for (const other of this.nodes) {
			if (other === node) continue
			if (Point.squareDistance(other, area) < reach2) area.nodes.push(other)
			for (const neighbor of node.linked) {
				if (other === neighbor) continue
				if (Point.squareDistance(other, neighbor) < clearance2) area.alwaysCovered++
				else if (this.canBeCovered(other, neighbor, area)) area.cones.push({ neighbor, node: other })
			}
		}
	}

	/** Whether a link from a neighbor to somewhere in the area can pass over a node */
	private canBeCovered(node: Point, neighbor: Point, area: SearchArea) {
		const { lineClearance } = this.options
		if (Point.squareDistance(node, neighbor) <= lineClearance * lineClearance) return false
		return distanceToSegment(node.x, node.y, neighbor, area) < area.radius + lineClearance
	}

	private addLinksNear(area: SearchArea, node: UntangleNode) {
		const reach = area.radius + this.options.lineClearance
		for (const link of this.links) {
			if (isEndOf(link, node) || Point.squareDistance(link.a, link.b) === 0) continue
			if (distanceToSegment(area.x, area.y, link.a, link.b) < reach) area.links.push(link)
			for (const neighbor of node.linked) {
				if (!isEndOf(link, neighbor) && canBeCrossed(link, neighbor, area)) area.shadows.push({ neighbor, link })
			}
		}
	}

	/** A node's position and the far ends of its links as they are now */
	private placeOf(node: UntangleNode): Move {
		return { node, x: node.x, y: node.y, ends: node.linked.map(({ x, y }) => ({ x, y })) }
	}

	/**
	 * Whether a move can have changed a node's score anywhere in the area it was searched in,
	 * judged by the moved node and its links both before and after the move
	 */
	affects(move: Move, node: UntangleNode, area: SearchArea) {
		if (move.node === node || node.linked.includes(move.node)) return true
		return this.reaches(move, node, area) || this.reaches(this.placeOf(move.node), node, area)
	}

	/** Whether another node in some place, or its links, can affect a node's score in an area */
	private reaches(place: Move, { linked }: UntangleNode, area: SearchArea) {
		const { lineClearance, minSpacing } = this.options
		const reach = area.radius + lineClearance
		if (Point.squareDistance(place, area) < (area.radius + minSpacing) ** 2) return true
		if (linked.some(n => distanceToSegment(place.x, place.y, n, area) < reach)) return true
		return place.ends.some(end => distanceToSegment(area.x, area.y, place, end) < reach
			|| linked.some(n => segmentDistance(place, end, n, area) < area.radius))
	}

	/**
	 * Moves several nodes at once, keeping the move only if their combined score improves
	 * and every new spot is free and inside the outline
	 */
	private tryMoveTogether(moves: { node: UntangleNode, to: Point }[]) {
		// Taken first, so each records the links as they were before any of the nodes moved
		const originals = moves.map(({ node }) => this.placeOf(node))
		const before = moves.reduce((sum, { node }) => sum + this.currentScore(node), 0)
		for (const { node, to } of moves) {
			node.x = to.x
			node.y = to.y
		}
		if (moves.every(({ node, to }) => this.isFree(node, to)) && this.scoresBelow(moves.map(m => m.node), before)) {
			this.moveLog.push(...originals)
			return
		}

		for (const { node, x, y } of originals) {
			node.x = x
			node.y = y
		}
	}

	/** Whether the combined score of some nodes where they are now is below a limit */
	private scoresBelow(nodes: UntangleNode[], limit: number) {
		let total = 0
		for (const node of nodes) {
			if (total >= limit) return false
			total += this.scoreAt(node, node, limit - total)
		}
		return total < limit
	}

	/** A node's score where it is now, remembered until any node moves */
	private currentScore(node: UntangleNode) {
		if (this.scoredAtMove !== this.moveLog.length) {
			this.scores.clear()
			this.scoredAtMove = this.moveLog.length
		}
		let score = this.scores.get(node)
		if (score === undefined) {
			score = this.scoreAt(node, node)
			this.scores.set(node, score)
		}
		return score
	}

	/**
	 * When a hub's link crosses the link between two of the hub's own neighbors, pushes that pair
	 * further out from the hub together. Moving only one of them can't clear the crossing.
	 */
	widenTriangles() {
		for (const hub of this.nodes) {
			for (const pair of linksWithin(hub.linked)) {
				if (pair.a.movable && pair.b.movable) this.widenPair(hub, pair)
			}
		}
	}

	private widenPair(hub: UntangleNode, pair: Link) {
		const crossed = hub.linked.filter(n => !isEndOf(pair, n) && segmentsCross(hub, n, pair.a, pair.b))
		if (crossed.length === 0) return

		const linkDistance = distanceToSegment(hub.x, hub.y, pair.a, pair.b)
		if (linkDistance === 0) return

		for (const spoke of crossed) {
			if (spoke.movable) this.pushBeyond(hub, spoke, pair, linkDistance)
		}
	}

	/**
	 * Pulls the end of a hub's link in close to the hub, and pushes a pair of its neighbors out just
	 * far enough that their link passes beyond it
	 * @param linkDistance How far the pair's link is from the hub
	 */
	private pushBeyond(hub: UntangleNode, spoke: UntangleNode, { a, b }: Link, linkDistance: number) {
		const { lineClearance, minSpacing } = this.options
		const spokeLength = Point.distance(spoke, hub)
		const shortLength = Math.min(spokeLength, minSpacing + lineClearance * 2)
		const factor = Math.max(1, (shortLength + lineClearance * 2) / linkDistance)
		if (factor > MAX_WIDEN_FACTOR) return

		const pushOut = ({ x, y }: Point) => ({ x: hub.x + (x - hub.x) * factor, y: hub.y + (y - hub.y) * factor })
		this.tryMoveTogether([
			{ node: a, to: pushOut(a) },
			{ node: b, to: pushOut(b) },
			{
				node: spoke,
				to: {
					x: hub.x + (spoke.x - hub.x) * shortLength / spokeLength,
					y: hub.y + (spoke.y - hub.y) * shortLength / spokeLength
				}
			}
		])
	}
}

/** The square of the distance from a point to a line, rounded down a little so it's never too large */
function squareDistanceToLine({ x, y }: Point, line: Line) {
	const distance = cross(x - line.x, y - line.y, line.dx, line.dy)
	return distance * distance * (1 - 1e-9)
}

/** Whether a link from a neighbor to somewhere in the area can cross another link */
function canBeCrossed({ a, b }: Link, neighbor: Point, area: SearchArea) {
	if (cross(a.x - neighbor.x, a.y - neighbor.y, b.x - neighbor.x, b.y - neighbor.y) === 0) return false
	return segmentDistance(a, b, neighbor, area) < area.radius
}
