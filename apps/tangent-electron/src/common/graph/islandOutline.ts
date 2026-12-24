import type { Point } from 'common/geometry'
import { distanceToSegment } from './geometry'

// Points around a circle drawn on its own; more make it rounder
const POINTS_PER_CIRCLE = 16
// The grid the outline is traced on, in the circles' units. Finer is smoother but slower.
const GRID_STEP = 3
// Large islands get a coarser grid, so outlining one never samples more cells than this
const MAX_CELLS = 60000

export interface Circle {
	x: number
	y: number
	r: number
}

export interface IslandShape {
	/** The island's nodes, each with the padding the outline keeps around it */
	nodes: Circle[]
	/** The island's links, as their two ends */
	links: [Point, Point][]
	/** How far the outline keeps from the island's links */
	linkPadding: number
}

/**
 * The outline of an island of linked nodes, e.g. to lasso it: it wraps each node, runs along
 * each link and takes in any space a loop of links encloses, so other nodes stay outside unless
 * they are close to the island or enclosed by it. Those are cut out of it, leaving a hole around them.
 * @param others Nodes that aren't part of the island, each with the gap to keep around it
 * @returns Closed loops, as the corners of polygons: the outer outline and any holes.
 * Drawn with the even-odd rule, the holes stay unfilled.
 */
export function islandOutline(island: IslandShape, others: Circle[] = []): Point[][] {
	const { nodes, links, linkPadding } = island
	if (!nodes.length) return []

	if (nodes.length === 1 && !links.length) {
		const node = nodes[0]
		if (!others.some(o => circlesOverlap(node, o))) return [circlePoints(node)]
	}

	const padded = links.map(ends => ends.map(end => ({ x: end.x, y: end.y, r: linkPadding })))
	const grid = gridAround([...nodes, ...padded.flat()])
	for (const node of nodes) {
		sampleAround(grid, [node], (x, y) => Math.hypot(x - node.x, y - node.y) - node.r, Math.min)
	}
	links.forEach(([a, b], i) => {
		sampleAround(grid, padded[i], (x, y) => distanceToSegment(x, y, a, b) - linkPadding, Math.min)
	})
	fillEnclosed(grid)

	// Other nodes are cut out: inside their gap counts as outside the island
	for (const other of others) {
		sampleAround(grid, [other], (x, y) => other.r - Math.hypot(x - other.x, y - other.y), Math.max)
	}

	return traceLoops(grid)
}

/** A field sampled on a grid of points, row by row */
interface FieldGrid {
	/** How far each point is outside the island: negative inside, and far outside where unsampled */
	field: Float64Array
	columns: number
	rows: number
	/** The position of the first point, and the distance between points */
	left: number
	top: number
	step: number
}

/** Every shape samples the points within this much of it, so cells next to the outline are exact */
function reachOf(step: number) {
	return step * 2
}

/** An unsampled grid over some shapes, with room around them for the outline to close */
function gridAround(shapes: Circle[]): FieldGrid {
	const { minX, minY, maxX, maxY } = boundsOf(shapes)
	const step = Math.max(GRID_STEP, Math.sqrt((maxX - minX) * (maxY - minY) / MAX_CELLS))
	const reach = reachOf(step)
	const left = minX - reach
	const top = minY - reach
	const columns = Math.ceil((maxX + reach - left) / step) + 1
	const rows = Math.ceil((maxY + reach - top) / step) + 1
	return { field: new Float64Array(columns * rows).fill(Infinity), columns, rows, left, top, step }
}

/** Combines the distance to a shape, covered by some circles, into the field around it */
function sampleAround(grid: FieldGrid, shape: Circle[], distance: (x: number, y: number) => number, combine: (current: number, d: number) => number) {
	const { field, columns, rows, left, top, step } = grid
	const { minX, minY, maxX, maxY } = boundsOf(shape)
	const reach = reachOf(step)
	const firstColumn = Math.max(0, Math.floor((minX - reach - left) / step))
	const lastColumn = Math.min(columns - 1, Math.ceil((maxX + reach - left) / step))
	const firstRow = Math.max(0, Math.floor((minY - reach - top) / step))
	const lastRow = Math.min(rows - 1, Math.ceil((maxY + reach - top) / step))
	for (let row = firstRow; row <= lastRow; row++) {
		const y = top + row * step
		for (let column = firstColumn; column <= lastColumn; column++) {
			const i = row * columns + column
			field[i] = combine(field[i], distance(left + column * step, y))
		}
	}
}

/** The area some circles cover */
function boundsOf(circles: Circle[]) {
	const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
	for (const { x, y, r } of circles) {
		bounds.minX = Math.min(bounds.minX, x - r)
		bounds.minY = Math.min(bounds.minY, y - r)
		bounds.maxX = Math.max(bounds.maxX, x + r)
		bounds.maxY = Math.max(bounds.maxY, y + r)
	}
	return bounds
}

/**
 * Makes every grid point outside the island that can't be reached from the grid's border,
 * i.e. space enclosed by a loop of links, part of the island, so the outline doesn't trace
 * a hole inside every loop
 */
function fillEnclosed(grid: FieldGrid) {
	const { field, step } = grid
	const reached = reachedFromBorder(grid)
	for (let i = 0; i < field.length; i++) {
		if (!reached[i] && field[i] >= 0) field[i] = -step
	}
}

/** Marks every grid point outside the island that can be reached from the grid's border */
function reachedFromBorder({ field, columns, rows }: FieldGrid) {
	const reached = new Uint8Array(field.length)
	const queue: number[] = []
	const visit = (i: number) => {
		if (reached[i] || field[i] < 0) return
		reached[i] = 1
		queue.push(i)
	}
	borderPoints(columns, rows).forEach(visit)
	while (queue.length) {
		const i = queue.pop()
		const column = i % columns
		if (column > 0) visit(i - 1)
		if (column < columns - 1) visit(i + 1)
		if (i >= columns) visit(i - columns)
		if (i < field.length - columns) visit(i + columns)
	}
	return reached
}

/** The indices of the points around the edge of a grid */
function borderPoints(columns: number, rows: number) {
	const points: number[] = []
	for (let column = 0; column < columns; column++) points.push(column, (rows - 1) * columns + column)
	for (let row = 0; row < rows; row++) points.push(row * columns, row * columns + columns - 1)
	return points
}

/** A node to lasso, as its island and its circle on screen */
export interface LassoNode extends Circle {
	island: number
}

/** A link to lasso along, as its island and its two ends on screen */
export interface LassoLink {
	island: number
	ends: [Point, Point]
}

export interface LassoSpacing {
	/** The space between a lassoed island's nodes and the lasso around them */
	padding: number
	/** The space between a lassoed island's links and the lasso along them */
	linkPadding: number
	/** The gap a lasso leaves around another island's node that it can't go around */
	gap: number
}

export interface Lasso {
	island: number
	/** The outline, as SVG path data */
	path: string
	aimed: boolean
}

/**
 * A lasso around every island, each following its island's nodes and links so it never seems to
 * contain another island's node
 * @returns The lassos, with the one aimed at last, so it's drawn on top of the others
 */
export function islandLassos(nodes: LassoNode[], links: LassoLink[], aimedIsland: number, spacing: LassoSpacing): Lasso[] {
	const shapes = new Map<number, IslandShape>()
	const gaps: { island: number, circle: Circle }[] = []
	for (const node of nodes) {
		if (!shapes.has(node.island)) shapes.set(node.island, { nodes: [], links: [], linkPadding: spacing.linkPadding })
		shapes.get(node.island).nodes.push({ x: node.x, y: node.y, r: node.r + spacing.padding })
		gaps.push({ island: node.island, circle: { x: node.x, y: node.y, r: node.r + spacing.gap } })
	}
	for (const link of links) shapes.get(link.island)?.links.push(link.ends)

	return [...shapes]
		.map(([island, shape]) => {
			const others = gaps.filter(g => g.island !== island).map(g => g.circle)
			const loops = islandOutline(shape, others)
			return {
				island,
				path: loops.map(loop => 'M' + loop.map(p => `${p.x},${p.y}`).join('L') + 'Z').join(''),
				aimed: island === aimedIsland
			}
		})
		.sort((a, b) => Number(a.aimed) - Number(b.aimed))
}

function circlesOverlap(a: Circle, b: Circle) {
	return Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r
}

function circlePoints(circle: Circle): Point[] {
	const points: Point[] = []
	for (let i = 0; i < POINTS_PER_CIRCLE; i++) {
		// Trigonometry is fine here: the outline is only drawn, never saved
		const angle = i / POINTS_PER_CIRCLE * 2 * Math.PI
		points.push({ x: circle.x + Math.cos(angle) * circle.r, y: circle.y + Math.sin(angle) * circle.r })
	}
	return points
}

// The sides of a grid cell
const TOP = 0
const RIGHT = 1
const BOTTOM = 2
const LEFT = 3

/**
 * The sides of a cell that the zero line joins, by which of its corners are inside: 8 for the top
 * left, 4 for the top right, 2 for the bottom right and 1 for the bottom left, added up
 */
const CELL_SEGMENTS: [number, number][][] = [
	[],
	[[LEFT, BOTTOM]],
	[[BOTTOM, RIGHT]],
	[[LEFT, RIGHT]],
	[[TOP, RIGHT]],
	[[LEFT, BOTTOM], [TOP, RIGHT]],
	[[TOP, BOTTOM]],
	[[LEFT, TOP]],
	[[LEFT, TOP]],
	[[TOP, BOTTOM]],
	[[LEFT, TOP], [BOTTOM, RIGHT]],
	[[TOP, RIGHT]],
	[[LEFT, RIGHT]],
	[[BOTTOM, RIGHT]],
	[[LEFT, BOTTOM]],
	[]
]

/**
 * The closed loops where a field sampled on a grid crosses zero (marching squares), with each
 * crossing placed along its cell edge by linear interpolation. The field must be positive all
 * around the grid's border, so every loop closes.
 */
function traceLoops(grid: FieldGrid): Point[][] {
	return followLoops(linkCrossings(grid))
		.filter(loop => loop.length > 2)
		.map(loop => loop.map(edge => crossingPoint(grid, edge)))
}

/**
 * Finds the cell edges that the zero line crosses, each with the two edges it goes on to.
 * Edges are numbered: horizontal ones first, from each grid point to the one on its right,
 * then vertical ones, from each grid point to the one below it.
 */
function linkCrossings({ field, columns, rows }: FieldGrid) {
	// Each crossing is shared by exactly two cells' segments
	const next = new Map<number, number[]>()
	const link = (a: number, b: number) => {
		if (!next.has(a)) next.set(a, [])
		if (!next.has(b)) next.set(b, [])
		next.get(a).push(b)
		next.get(b).push(a)
	}

	for (let row = 0; row < rows - 1; row++) {
		for (let column = 0; column < columns - 1; column++) {
			const i = row * columns + column
			const segments = cellSegments(field[i], field[i + 1], field[i + columns + 1], field[i + columns])
			if (!segments.length) continue

			const vertical = field.length + i
			// In the order of the sides' numbers
			const edges = [i, vertical + 1, i + columns, vertical]
			for (const [a, b] of segments) link(edges[a], edges[b])
		}
	}
	return next
}

/** The sides of a cell that the zero line joins, from the field's values at its corners */
function cellSegments(topLeft: number, topRight: number, bottomRight: number, bottomLeft: number) {
	const inside = (value: number) => Number(value < 0)
	const corners = inside(topLeft) * 8 + inside(topRight) * 4 + inside(bottomRight) * 2 + inside(bottomLeft)
	// With two opposite corners inside, the center decides whether they join through the middle.
	// The line then cuts off the other two corners, as if those were the ones inside.
	const isSaddle = corners === 5 || corners === 10
	const joined = isSaddle && (topLeft + topRight + bottomRight + bottomLeft) / 4 < 0
	return CELL_SEGMENTS[joined ? 15 - corners : corners]
}

/** Follows linked crossings around until each loop closes */
function followLoops(next: Map<number, number[]>) {
	const loops: number[][] = []
	const visited = new Set<number>()
	for (const start of next.keys()) {
		const loop: number[] = []
		let previous = -1
		let current = start
		while (!visited.has(current)) {
			visited.add(current)
			loop.push(current)
			const [a, b] = next.get(current)
			const following = a !== previous ? a : b
			previous = current
			current = following
		}
		loops.push(loop)
	}
	return loops
}

/** Where along a cell edge the field crosses zero */
function crossingPoint({ field, columns, left, top, step }: FieldGrid, edge: number): Point {
	const vertical = edge >= field.length
	const index = vertical ? edge - field.length : edge
	const column = index % columns
	const row = Math.floor(index / columns)
	const v1 = field[index]
	const v2 = field[index + (vertical ? columns : 1)]
	// Unsampled points are far outside; the crossing is then at the sampled end
	const t = v1 === Infinity ? 1 : v2 === Infinity ? 0 : v1 / (v1 - v2)
	const x = left + column * step
	const y = top + row * step
	return vertical ? { x, y: y + step * t } : { x: x + step * t, y }
}
