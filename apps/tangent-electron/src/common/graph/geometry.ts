import type { Point } from 'common/geometry'

/** The distance from (x, y) to the line segment from `a` to `b` */
export function distanceToSegment(x: number, y: number, a: Point, b: Point) {
	const dx = b.x - a.x
	const dy = b.y - a.y
	const lengthSquared = dx * dx + dy * dy
	const t = lengthSquared ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lengthSquared)) : 0
	const cx = a.x + t * dx - x
	const cy = a.y + t * dy - y
	// Not `Math.hypot`, which is slower and may round differently elsewhere, changing layouts
	return Math.sqrt(cx * cx + cy * cy)
}

function orientation(p: Point, q: Point, r: Point) {
	const value = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
	return value > 0 ? 1 : value < 0 ? -1 : 0
}

/** Whether the boxes around the segments `a`–`b` and `c`–`d` overlap, a quick way to rule out most pairs */
function boundsOverlap(a: Point, b: Point, c: Point, d: Point) {
	return Math.max(a.x, b.x) >= Math.min(c.x, d.x)
		&& Math.max(c.x, d.x) >= Math.min(a.x, b.x)
		&& Math.max(a.y, b.y) >= Math.min(c.y, d.y)
		&& Math.max(c.y, d.y) >= Math.min(a.y, b.y)
}

/** Whether the segments `a`–`b` and `c`–`d` properly cross; touching at an end or overlapping on a line doesn't count */
export function segmentsCross(a: Point, b: Point, c: Point, d: Point) {
	return boundsOverlap(a, b, c, d)
		&& orientation(a, b, c) * orientation(a, b, d) < 0
		&& orientation(c, d, a) * orientation(c, d, b) < 0
}

/** The shortest distance between the segments `a`–`b` and `c`–`d` */
export function segmentDistance(a: Point, b: Point, c: Point, d: Point) {
	if (segmentsCross(a, b, c, d)) return 0
	return Math.min(
		distanceToSegment(a.x, a.y, c, d),
		distanceToSegment(b.x, b.y, c, d),
		distanceToSegment(c.x, c.y, a, b),
		distanceToSegment(d.x, d.y, a, b))
}

/** The cross product of two vectors: positive when the second is clockwise from the first on screen */
export function cross(ax: number, ay: number, bx: number, by: number) {
	return ax * by - ay * bx
}
