import type { Point } from 'common/geometry'
import { compareIds, type Graph } from './graphTypes'
import { createSimulation, type ForceLink, gravityForce, linkForce, manyBodyForce, runForces } from './runForces'
import { hashString, mulberry32 } from './seededRandom'
import { untangleLayout } from './untangleLayout'

/** Node positions keyed by node id */
export type GraphLayout = Map<string, Point>

export interface LayoutOptions {
	/**
	 * Nodes from the previous layout to place again as if they were new, e.g. orphans that just
	 * got their first link: otherwise they'd stay out among the orphans, far from what they link to
	 */
	placeAgain?: string[]
}

// Tuned on `Documentation/` to group linked notes while staying about as compact as
// d3's defaults: more precise neighborhoods and fewer crossings than repulsion -30, links 30, gravity 0.05
/** The resting length of links */
const LINK_DISTANCE = 7.5
/** The space each orphan occupies */
const ORPHAN_SPACING = 24
/** The gap kept between separate islands and orphans */
const ISLAND_GAP = 24
/** How strongly nodes push each other apart, growing with the square root of their links so hubs make room */
const REPULSION = -30
/** How strongly each island is pulled toward its center in a fresh layout */
const GRAVITY = 0.15
/** How close to another node a node may be moved to avoid a crossing; smaller removes more crossings but packs nodes tighter */
const UNTANGLE_SPACING = 10
/** How close a node may be to a link it isn't part of */
export const LINE_CLEARANCE = 4

// A fresh layout cools slowly over many steps, which untangles more than d3's 300
const FRESH_STEPS = 600
const FRESH_ALPHA_DECAY = 0.0114
// A second pass fixes nodes crossed by moves made after them: on `Documentation/` it leaves 4% fewer crossings
const UNTANGLE_PASSES = 2

/** Radius of the disc fresh starting positions are seeded within */
const SEED_RADIUS = 100
const LAYOUT_SEED = 0x7A4E

interface Circle {
	x: number
	y: number
	r: number
}

interface Island {
	/** Node indices, ascending */
	nodes: number[]
}

/** The graph being laid out, by node index, and the positions being computed */
interface LayoutContext {
	ids: string[]
	links: ForceLink[]
	neighbors: number[][]
	/** Largest first */
	islands: Island[]
	x: Float64Array
	y: Float64Array
}

/**
 * Lays out a graph deterministically.
 *
 * Without a previous layout, every node starts at a position seeded from its id and the islands
 * are simulated. With one, every linked node keeps its previous position, new nodes are placed in
 * the best free spot near their neighbors, and removed nodes are dropped. Orphans only move to
 * make room for a new island.
 *
 * Separate islands and orphans are packed around the largest island without overlapping.
 */
export function layoutGraph(graph: Graph, previous?: GraphLayout, options?: LayoutOptions): GraphLayout {
	const ids = [...new Set(graph.nodes.map(n => n.id))].sort(compareIds)
	const indexOf = new Map(ids.map((id, i) => [id, i]))
	const links = uniqueLinks(graph, indexOf)
	const neighbors = neighborLists(ids.length, links)
	const context: LayoutContext = {
		ids,
		links,
		neighbors,
		islands: findIslands(neighbors),
		x: new Float64Array(ids.length),
		y: new Float64Array(ids.length)
	}

	const placeAgain = new Set(options?.placeAgain)
	const known = ids.map(id => (!placeAgain.has(id) && previous?.get(id)) || null)

	if (known.some(p => p)) {
		updateLayout(context, known)
	}
	else {
		freshLayout(context)
	}

	const result: GraphLayout = new Map()
	for (let i = 0; i < ids.length; i++) {
		// Round so a layout read back from disk is identical to the one in memory
		result.set(ids[i], { x: round(context.x[i]), y: round(context.y[i]) })
	}
	return result
}

function round(value: number) {
	return Math.round(value * 100) / 100
}

function uniqueLinks(graph: Graph, indexOf: Map<string, number>): ForceLink[] {
	const seen = new Set<number>()
	const links: ForceLink[] = []
	const count = indexOf.size
	for (const edge of graph.edges) {
		const a = indexOf.get(edge.from)
		const b = indexOf.get(edge.to)
		if (a === undefined || b === undefined || a === b) continue
		const source = Math.min(a, b)
		const target = Math.max(a, b)
		const key = source * count + target
		if (seen.has(key)) continue
		seen.add(key)
		links.push({ source, target })
	}
	return links.sort((l, r) => l.source - r.source || l.target - r.target)
}

function neighborLists(count: number, links: ForceLink[]): number[][] {
	const result: number[][] = Array.from({ length: count }, () => [])
	for (const link of links) {
		result[link.source].push(link.target)
		result[link.target].push(link.source)
	}
	for (const list of result) list.sort((a, b) => a - b)
	return result
}

/** Connected islands, largest first, ties broken by lowest node index */
function findIslands(neighbors: number[][]): Island[] {
	const seen = new Set<number>()
	const islands: Island[] = []
	for (let start = 0; start < neighbors.length; start++) {
		if (!seen.has(start)) islands.push({ nodes: connectedTo(start, neighbors, seen) })
	}
	return islands.sort((a, b) => b.nodes.length - a.nodes.length || a.nodes[0] - b.nodes[0])
}

/** Every node that can be reached from a node, itself included, in ascending order; adds them to `seen` */
function connectedTo(start: number, neighbors: number[][], seen: Set<number>) {
	// Nodes added while going over the list are visited too
	const nodes = [start]
	seen.add(start)
	for (const node of nodes) {
		const found = neighbors[node].filter(n => !seen.has(n))
		for (const n of found) seen.add(n)
		nodes.push(...found)
	}
	return nodes.sort((a, b) => a - b)
}

/**
 * A point in the unit disc derived only from the id
 */
function seededPoint(id: string): Point {
	const random = mulberry32(hashString(id))
	for (;;) {
		const x = random() * 2 - 1
		const y = random() * 2 - 1
		if (x * x + y * y <= 1) return { x, y }
	}
}

/** Lays out an island's nodes from their starting positions with forces, then untangles them */
function simulateFreshIsland({ links, neighbors, x, y }: LayoutContext, { nodes }: Island) {
	const local = new Map(nodes.map((n, i) => [n, i]))
	const localLinks: ForceLink[] = []
	for (const link of links) {
		const source = local.get(link.source)
		const target = local.get(link.target)
		if (source !== undefined && target !== undefined) localLinks.push({ source, target })
	}

	const sim = createSimulation(nodes.length, mulberry32(LAYOUT_SEED))
	nodes.forEach((n, i) => {
		sim.x[i] = x[n]
		sim.y[i] = y[n]
	})

	// Each node's repulsion grows with the square root of its links, so hubs make room
	const charges = Float64Array.from(nodes, n => REPULSION * Math.sqrt(neighbors[n].length + 1))
	runForces(sim, [
		manyBodyForce(charges),
		linkForce(localLinks, sim.count, LINK_DISTANCE),
		gravityForce(GRAVITY)
	], { steps: FRESH_STEPS, alpha: 1, alphaDecay: FRESH_ALPHA_DECAY })

	nodes.forEach((n, i) => {
		x[n] = sim.x[i]
		y[n] = sim.y[i]
	})

	// Forces alone leave nodes stuck on the wrong side of their neighbors; move those where it avoids crossings
	untangleLayout(nodes, { neighbors, x, y }, {
		passes: UNTANGLE_PASSES,
		minSpacing: UNTANGLE_SPACING,
		lineClearance: LINE_CLEARANCE
	})
}

/**
 * The median length of the links between known nodes, which a new leaf is placed at from its
 * neighbor so it fits in with the rest
 */
function typicalLinkLength(links: ForceLink[], known: Point[]) {
	const lengths: number[] = []
	for (const { source, target } of links) {
		const a = known[source]
		const b = known[target]
		if (a && b) lengths.push(Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2))
	}
	if (!lengths.length) return UNTANGLE_SPACING * 2
	lengths.sort((a, b) => a - b)
	return lengths[Math.floor(lengths.length / 2)]
}

function freshLayout(context: LayoutContext) {
	const { islands, x, y } = context
	const placed: Circle[] = []
	for (const island of islands.filter(c => c.nodes.length > 1)) {
		placeIsland(context, island, placed)
	}
	const orphans = islands.filter(c => c.nodes.length === 1).map(c => c.nodes[0])
	placeOrphanRings(orphans, placed, x, y)
}

/**
 * Lays out an island afresh from path-seeded positions, then moves it to the first free spot
 * next to the islands already placed, which it joins
 * @returns The circle the island now takes up
 */
function placeIsland(context: LayoutContext, island: Island, placed: Circle[]): Circle {
	const { ids, x, y } = context
	for (const n of island.nodes) {
		const p = seededPoint(ids[n])
		x[n] = p.x * SEED_RADIUS
		y[n] = p.y * SEED_RADIUS
	}
	simulateFreshIsland(context, island)

	const circle = boundingCircle(island, context)
	const target = placed.length === 0
		? { x: 0, y: 0 }
		: findFreeSpot(placed, circle.r, ISLAND_GAP)
	moveIsland(island, context, { x: target.x - circle.x, y: target.y - circle.y })
	const result = { x: target.x, y: target.y, r: circle.r }
	placed.push(result)
	return result
}

function updateLayout(context: LayoutContext, known: Point[]) {
	const { islands, x, y } = context
	known.forEach((point, n) => {
		if (!point) return
		x[n] = point.x
		y[n] = point.y
	})

	const linked = islands.filter(island => island.nodes.length > 1)
	const isNew = (island: Island) => !island.nodes.some(n => known[n])
	const knownIslands = linked.filter(island => !isNew(island))
	placeNewNodes(context, knownIslands, known)

	// New islands go next to the existing islands, as in a fresh layout, rather than outside the orphans
	const islandObstacles = knownIslands.map(island => boundingCircle(island, context))
	const newIslandCircles = linked.filter(isNew).map(island => placeIsland(context, island, islandObstacles))

	updateOrphans(context, known, islandObstacles, newIslandCircles)
}

/** Places the new nodes of islands that already have some known ones */
function placeNewNodes(context: LayoutContext, islands: Island[], known: Point[]) {
	const placed = Uint8Array.from(known, point => point ? 1 : 0)
	for (const island of islands) placeNearNeighbors(context, island, placed)

	// Known nodes stay put, so new ones are placed by searching for the best free spot near their
	// neighbors. With forces, every known node would push them outward, to the edge of the island.
	const newNodes = new Set(islands.flatMap(island => island.nodes).filter(n => !known[n]))
	if (!newNodes.size) return

	const everyPlaced = known.map((_, n) => n).filter(n => placed[n])
	untangleLayout(everyPlaced, context, {
		passes: UNTANGLE_PASSES,
		minSpacing: UNTANGLE_SPACING,
		lineClearance: LINE_CLEARANCE,
		movable: newNodes,
		place: newNodes,
		placeDistance: typicalLinkLength(context.links, known)
	})
}

/**
 * Orphans only move when a new island lands on them: then every orphan is placed again in rings
 * around the islands. Otherwise they stay put and new orphans fill the nearest free spots.
 */
function updateOrphans({ islands, x, y }: LayoutContext, known: Point[], islandObstacles: Circle[], newIslands: Circle[]) {
	const radius = ORPHAN_SPACING / 2
	const orphans = islands.filter(island => island.nodes.length === 1).map(island => island.nodes[0])
	const knownOrphans = orphans.filter(n => known[n])

	if (knownOrphans.some(n => overlapsAny(newIslands, { x: x[n], y: y[n], r: radius }, ISLAND_GAP))) {
		placeOrphanRings(orphans, islandObstacles, x, y)
	}
	else {
		const obstacles = [...islandObstacles, ...knownOrphans.map(n => ({ x: x[n], y: y[n], r: radius }))]
		placeOrphans(orphans.filter(n => !known[n]), obstacles, x, y)
	}
}

/**
 * Places each unplaced node of an island at the centroid of its placed neighbors,
 * spreading outward from the placed nodes until the whole island is placed.
 */
function placeNearNeighbors({ ids, neighbors, x, y }: LayoutContext, { nodes }: Island, placed: Uint8Array) {
	let remaining = nodes.filter(n => !placed[n])
	while (remaining.length) {
		const placedThisPass: number[] = []
		for (const n of remaining) {
			let sumX = 0
			let sumY = 0
			let found = 0
			for (const m of neighbors[n]) {
				if (!placed[m]) continue
				sumX += x[m]
				sumY += y[m]
				found++
			}
			if (found === 0) continue

			// Offset from the centroid so new nodes never start on top of an existing one
			const offset = seededPoint(ids[n])
			x[n] = sumX / found + offset.x * LINK_DISTANCE
			y[n] = sumY / found + offset.y * LINK_DISTANCE
			placedThisPass.push(n)
		}
		for (const n of placedThisPass) placed[n] = 1
		remaining = remaining.filter(n => !placed[n])
	}
}

/**
 * Places orphans in rings around everything already placed. Each ring's orphans are spread evenly
 * around it, so a ring that isn't full doesn't leave a gap on one side.
 */
function placeOrphanRings(orphans: number[], obstacles: Circle[], x: Float64Array, y: Float64Array) {
	if (obstacles.length === 0) {
		placeOrphans(orphans, obstacles, x, y)
		return
	}

	const radius = ORPHAN_SPACING / 2
	const step = radius * 2
	const center = obstacles[0]
	let remaining = orphans
	for (let ring = 0; remaining.length; ring++) {
		const free = ringSpots(center, center.r + radius + ring * step, step, ring)
			.filter(p => !overlapsAny(obstacles, { ...p, r: radius }, 0))

		const count = Math.min(free.length, remaining.length)
		for (let i = 0; i < count; i++) {
			const spot = free[Math.floor(i * free.length / count)]
			x[remaining[i]] = spot.x
			y[remaining[i]] = spot.y
			obstacles.push({ x: spot.x, y: spot.y, r: radius })
		}
		remaining = remaining.slice(count)
	}
}

function placeOrphans(orphans: number[], obstacles: Circle[], x: Float64Array, y: Float64Array) {
	const radius = ORPHAN_SPACING / 2
	const search: FreeSpotSearch = { ring: 0 }
	for (const n of orphans) {
		const spot = obstacles.length === 0
			? { x: 0, y: 0 }
			: findFreeSpot(obstacles, radius, 0, search)
		x[n] = spot.x
		y[n] = spot.y
		obstacles.push({ x: spot.x, y: spot.y, r: radius })
	}
}

/** The circle around an island, with room for an orphan's half of the space next to it */
function boundingCircle({ nodes }: Island, { x, y }: LayoutContext): Circle {
	let cx = 0
	let cy = 0
	for (const n of nodes) {
		cx += x[n]
		cy += y[n]
	}
	cx /= nodes.length
	cy /= nodes.length
	let r2 = 0
	for (const n of nodes) {
		const dx = x[n] - cx
		const dy = y[n] - cy
		r2 = Math.max(r2, dx * dx + dy * dy)
	}
	return { x: cx, y: cy, r: Math.sqrt(r2) + ORPHAN_SPACING / 2 }
}

function moveIsland({ nodes }: Island, { x, y }: LayoutContext, by: Point) {
	for (const n of nodes) {
		x[n] += by.x
		y[n] += by.y
	}
}

interface FreeSpotSearch {
	/** The ring to resume searching from, so equal-sized items don't rescan filled rings */
	ring: number
}

/**
 * Finds the first spot, on rings spreading out from the first (largest) circle,
 * where a circle of the given radius overlaps none of the others.
 */
function findFreeSpot(circles: Circle[], radius: number, gap: number, search: FreeSpotSearch = { ring: 0 }): Point {
	const center = circles[0]
	const step = radius * 2 + gap
	for (let ring = search.ring; ; ring++) {
		const spot = ringSpots(center, center.r + gap + radius + ring * step, step, ring)
			.find(p => !overlapsAny(circles, { ...p, r: radius }, gap))
		if (spot) {
			search.ring = ring
			return spot
		}
	}
}

/**
 * Evenly spaced spots on a ring around a circle, `step` apart. Alternate rings are staggered so
 * spots don't line up. Trigonometry is fine here: it only runs when placing, outside the simulation loop.
 */
function ringSpots(center: Circle, ringRadius: number, step: number, ring: number): Point[] {
	const slots = Math.max(1, Math.floor(2 * Math.PI * ringRadius / step))
	const offset = ring % 2 === 0 ? 0 : 0.5
	const spots: Point[] = []
	for (let slot = 0; slot < slots; slot++) {
		const angle = (slot + offset) / slots * 2 * Math.PI
		spots.push({ x: center.x + Math.cos(angle) * ringRadius, y: center.y + Math.sin(angle) * ringRadius })
	}
	return spots
}

function overlapsAny(circles: Circle[], { x, y, r }: Circle, gap: number) {
	for (const circle of circles) {
		const dx = circle.x - x
		const dy = circle.y - y
		const min = circle.r + r + gap
		if (dx * dx + dy * dy < min * min) return true
	}
	return false
}
