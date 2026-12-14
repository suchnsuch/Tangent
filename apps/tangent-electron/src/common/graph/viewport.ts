import type { Point } from 'common/geometry'
import type { Circle } from './islandOutline'

/** How the graph is shown: layout positions are scaled by `zoom`, then moved by `pan` */
export interface GraphViewport {
	zoom: number
	pan: Point
}

/** The size of the view */
export interface ViewSize {
	width: number
	height: number
}

function boundsOf(points: Point[]) {
	let minX = Infinity
	let minY = Infinity
	let maxX = -Infinity
	let maxY = -Infinity
	for (const p of points) {
		minX = Math.min(minX, p.x)
		maxX = Math.max(maxX, p.x)
		minY = Math.min(minY, p.y)
		maxY = Math.max(maxY, p.y)
	}
	return { minX, minY, maxX, maxY }
}

/**
 * The viewport that fits points into a view of the given size, centered, with `margin` around them,
 * zooming in no further than `maxZoom`. Null without points.
 */
export function fitPoints(points: Point[], view: ViewSize, margin: number, maxZoom = Infinity): GraphViewport {
	if (!points.length) return null
	const { minX, minY, maxX, maxY } = boundsOf(points)
	const zoom = Math.min(
		maxZoom,
		(view.width - margin * 2) / Math.max(maxX - minX, 1),
		(view.height - margin * 2) / Math.max(maxY - minY, 1))
	return { zoom, pan: centerPoints(points, view, zoom) }
}

/** The pan that centers points in a view of the given size at `zoom` */
export function centerPoints(points: Point[], { width, height }: ViewSize, zoom: number): Point {
	const { minX, minY, maxX, maxY } = boundsOf(points)
	return {
		x: width / 2 - (minX + maxX) / 2 * zoom,
		y: height / 2 - (minY + maxY) / 2 * zoom
	}
}

/**
 * The pan that brings a point, in layout units scaled by the zoom, at least `margin` inside a view
 * of the given size, moving as little as possible; `pan` itself when it already is
 */
export function keepInView(point: Point, pan: Point, { width, height }: ViewSize, margin: number): Point {
	const x = point.x + pan.x
	const y = point.y + pan.y
	let dx = 0
	let dy = 0
	if (x < margin) dx = margin - x
	else if (x > width - margin) dx = width - margin - x
	if (y < margin) dy = margin - y
	else if (y > height - margin) dy = height - margin - y
	return dx || dy ? { x: pan.x + dx, y: pan.y + dy } : pan
}

/** The pan that keeps the view point `anchor` over the same spot of the graph when zooming from `fromZoom` to `toZoom` */
export function zoomAround(pan: Point, anchor: Point, fromZoom: number, toZoom: number): Point {
	const ratio = toZoom / fromZoom
	return {
		x: anchor.x - (anchor.x - pan.x) * ratio,
		y: anchor.y - (anchor.y - pan.y) * ratio
	}
}

/** The id of the node shown nearest to a point in the view, or null without nodes */
export function nearestNode(point: Point, nodes: Iterable<[string, Point]>, { zoom, pan }: GraphViewport): string {
	let nearest: string = null
	let nearestDistance = Infinity
	for (const [id, p] of nodes) {
		const dx = p.x * zoom + pan.x - point.x
		const dy = p.y * zoom + pan.y - point.y
		const distance = dx * dx + dy * dy
		if (distance < nearestDistance) {
			nearest = id
			nearestDistance = distance
		}
	}
	return nearest
}

/** A box shown beside a node */
export interface NodeBox {
	width: number
	/** The space between the box and the node, and above the box at the top of the view */
	gap: number
	/** How far above the node's center the box starts */
	lift: number
}

/** Where a box goes beside a node in the view: to its right, or to its left when it doesn't fit there */
export function besideNode(node: Circle, { width, gap, lift }: NodeBox, viewWidth: number): Point {
	const offset = node.r + gap
	const fitsRight = node.x + offset + width <= viewWidth
	return {
		x: fitsRight ? node.x + offset : node.x - offset - width,
		y: Math.max(gap, node.y - lift)
	}
}
