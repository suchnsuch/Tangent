import type { Point } from 'common/geometry'
import { cross } from './geometry'

/** A node on a line it isn't part of looks connected to it, which is worse than any number of crossings */
export const ON_LINE_PENALTY = 100000
/** Larger than any score a spot can reach, marking spots a node may not move to */
export const FORBIDDEN = 1e12
// Keeps rounding from dropping a region that only just reaches a search area
const ROUNDING_SLACK = 1e-6

/** A line to search for a better spot along, through a point */
export interface Line extends Point {
	/** The unit vector it runs along */
	dx: number
	dy: number
	/**
	 * How far from the line's point the node would rather be, e.g. from its hub so its link keeps
	 * its length; null for as close to its current spot as possible
	 */
	preferredDistance: number
}

interface Circle extends Point {
	radius: number
}

export interface Segment {
	a: Point
	b: Point
}

/** Where a node may move to, and what around it can affect its score there */
export interface SearchArea extends Circle {
	/** Nodes it could come too close to */
	nodes: Point[]
	/** Links it could come too close to */
	links: Segment[]
	/** Nodes that its link to one of its neighbors could pass too close to */
	cones: { neighbor: Point, node: Point }[]
	/** Links that its link to one of its neighbors could cross */
	shadows: { neighbor: Point, link: Segment }[]
}

export interface Spot extends Point {
	score: number
	/** The square of how far it is from where the node is now */
	move: number
}

/** Whether a spot has a better score than another, or the same one closer by */
export function isBetterSpot(spot: Spot, other: Spot) {
	return spot.score < other.score || (spot.score === other.score && spot.move < other.move)
}

/** The better of two spots, where `other` may be null */
function betterSpot(spot: Spot, other: Spot) {
	return !other || isBetterSpot(spot, other) ? spot : other
}

interface Disc extends Point {
	/** The square of its radius */
	radius2: number
}

/** What limits where any node may go */
export interface SearchLimits {
	minSpacing: number
	lineClearance: number
	/** The circle that spots must stay within */
	outline: Disc
}

/** A part of a line, as distances along it from its point */
interface Interval {
	from: number
	to: number
}

/** A part of a line along which a spot's score doesn't change, as far as is known */
interface Stretch extends Interval {
	score: number
}

/** A list of numbers that keeps its memory when it's emptied, to be filled again for every line */
class NumberList {
	values = new Float64Array(64)
	count = 0

	add(value: number) {
		if (this.count === this.values.length) this.values = grown(this.values)
		this.values[this.count++] = value
	}

	sort() {
		const { values, count } = this
		// The built-in sort has a high fixed cost, and there are usually only a few values
		if (count > 40) {
			values.subarray(0, count).sort()
			return
		}
		for (let i = 1; i < count; i++) {
			const value = values[i]
			let j = i - 1
			while (j >= 0 && values[j] > value) {
				values[j + 1] = values[j]
				j--
			}
			values[j + 1] = value
		}
	}
}

function grown(values: Float64Array) {
	const result = new Float64Array(values.length * 2)
	result.set(values)
	return result
}

/** The stretches of a line that a node may still move to, in order along it */
class FreeStretches {
	private starts = new Float64Array(64)
	private ends = new Float64Array(64)
	count = 0

	// Everything from the start of the first stretch to the end of the last
	get from() { return this.starts[0] }
	get to() { return this.ends[this.count - 1] }

	toList(): Stretch[] {
		return Array.from({ length: this.count }, (_, i) => ({ from: this.starts[i], to: this.ends[i], score: 0 }))
	}

	reset({ from, to }: Interval) {
		this.starts[0] = from
		this.ends[0] = to
		this.count = 1
	}

	/** Takes out a part of the line */
	remove({ from, to }: Interval) {
		const { starts, ends } = this
		let first = 0
		while (first < this.count && ends[first] <= from) first++
		let last = first
		while (last < this.count && starts[last] < to) last++
		if (first === last) return

		// What's left of the first and last stretches it overlaps, which may be the same one
		const before = Number(starts[first] < from)
		const after = Number(ends[last - 1] > to)
		const end = ends[last - 1]
		this.replace(first, last, before + after)
		if (before) this.ends[first] = from
		if (after) {
			this.starts[first + before] = to
			this.ends[first + before] = end
		}
	}

	/** Makes room for `size` stretches in place of those from `first` up to `last` */
	private replace(first: number, last: number, size: number) {
		const shift = first + size - last
		if (shift === 0) return
		if (this.count + shift > this.starts.length) {
			this.starts = grown(this.starts)
			this.ends = grown(this.ends)
		}
		this.starts.copyWithin(last + shift, last, this.count)
		this.ends.copyWithin(last + shift, last, this.count)
		this.count += shift
	}
}

/**
 * The regions of one kind around a search area, and where they start and end along the line being
 * searched, e.g. where links would cross. Every region is where all of its half-planes overlap.
 */
class Regions {
	/** How much being inside one region adds to a spot's score */
	private readonly weight: number

	/** For each half-plane, its value at the lines' origin and how much that changes along x and y; it's positive inside */
	private readonly planes = new NumberList()
	/** Where the half-planes of each region end */
	private regionEnds: number[] = []
	/** How many regions cover the whole area, whichever line is searched */
	private covering = 0

	/** The part of the line inside the last region checked */
	private readonly inside: Interval = { from: 0, to: 0 }

	// The line being split, the part of it that's split, and where each region starts and ends
	// there, worked out as they're needed
	private line: Line = null
	private span: Interval = null
	private readonly regionStarts = new NumberList()
	private readonly regionStops = new NumberList()

	// The starts and ends within the stretch being split
	private readonly starts = new NumberList()
	private readonly ends = new NumberList()

	constructor(weight: number) {
		this.weight = weight
	}

	/** What the regions add to the score everywhere in the area */
	get leastScore() { return this.covering * this.weight }

	/** Forgets every region, to add those around another area */
	clear() {
		this.planes.count = 0
		this.regionEnds.length = 0
		this.covering = 0
	}

	/** Adds a half-plane to the region being added */
	addPlane(value: number, alongX: number, alongY: number) {
		this.planes.add(value)
		this.planes.add(alongX)
		this.planes.add(alongY)
	}

	/**
	 * Completes a region once its half-planes are added. One that misses the area is dropped, and
	 * one that covers it is only counted, so neither has to be checked for every line.
	 * @param around The area, with its center as seen from the lines' origin
	 */
	finishRegion({ x, y, radius }: Circle) {
		const { planes } = this
		const { values } = planes
		const first = this.regionEnds[this.regionEnds.length - 1] ?? 0
		let covers = true
		for (let i = first; i < planes.count; i += 3) {
			const alongX = values[i + 1]
			const alongY = values[i + 2]
			const center = values[i] + alongX * x + alongY * y
			const reach = (radius + ROUNDING_SLACK) * Math.sqrt(alongX * alongX + alongY * alongY)
			if (center + reach <= 0) {
				planes.count = first
				return
			}
			if (center - reach <= 0) covers = false
		}
		if (covers) {
			planes.count = first
			this.covering++
		}
		else this.regionEnds.push(planes.count)
	}

	/** Leaves out the parts of a line inside any of the regions */
	removeFrom(free: FreeStretches, line: Line) {
		for (let region = 0; region < this.regionEnds.length && free.count; region++) {
			if (this.findOn(line, region, free)) free.remove(this.inside)
		}
	}

	/**
	 * Splits free stretches of a line where regions start and end, adding what they add to the score.
	 * The parts are given one stretch at a time, as `onParts` may lower the limit for the next.
	 * @param limit The highest score of the parts to give
	 * @param onParts Called with the parts of a stretch, returning the new limit
	 */
	split(stretches: Stretch[], line: Line, limit: number, onParts: (parts: Stretch[]) => number) {
		this.line = line
		this.span = {
			from: stretches.reduce((from, stretch) => Math.min(from, stretch.from), Infinity),
			to: stretches.reduce((to, stretch) => Math.max(to, stretch.to), -Infinity)
		}
		this.regionStarts.count = 0
		this.regionStops.count = 0
		for (const stretch of stretches) {
			const start = this.enter(stretch, limit)
			if (start) limit = onParts(this.walk(start, limit))
		}
	}

	/**
	 * Collects where regions start and end within a stretch
	 * @returns The stretch with the score at its start, or null when all of it is over the limit
	 */
	private enter(stretch: Stretch, limit: number): Stretch {
		const { regionStarts, regionStops, starts, ends, weight } = this
		starts.count = 0
		ends.count = 0
		// Counts the regions covering the whole stretch, which are enough to rule out most of them
		let least = stretch.score + this.leastScore
		let score = least
		for (let region = 0; region < this.regionEnds.length && least <= limit; region++) {
			if (!this.overlaps(region, stretch)) continue
			const start = regionStarts.values[region]
			const end = regionStops.values[region]
			if (start > stretch.from) starts.add(start)
			else score += weight
			if (end < stretch.to) ends.add(end)
			else if (start <= stretch.from) least += weight
		}
		return least <= limit ? { from: stretch.from, to: stretch.to, score } : null
	}

	/** Whether a region is anywhere in a stretch. Regions have to be asked about in order. */
	private overlaps(region: number, { from, to }: Interval) {
		const { regionStarts, regionStops, inside } = this
		if (region === regionStarts.count) {
			const isOnLine = this.findOn(this.line, region, this.span)
			regionStarts.add(isOnLine ? inside.from : Infinity)
			regionStops.add(isOnLine ? inside.to : -Infinity)
		}
		return regionStarts.values[region] < to && regionStops.values[region] > from
	}

	/** Walks along a stretch, past the starts and ends of the regions in order */
	private walk({ from, to, score }: Stretch, limit: number) {
		const { starts, ends, weight } = this
		starts.sort()
		ends.sort()

		const parts: Stretch[] = []
		let nextStart = 0
		let nextEnd = 0
		while (from < to) {
			const start = nextStart < starts.count ? starts.values[nextStart] : Infinity
			const end = nextEnd < ends.count ? ends.values[nextEnd] : Infinity
			const next = Math.min(start, end, to)
			if (next > from && score <= limit) parts.push({ from, to: next, score })
			from = next
			if (start < end) {
				nextStart++
				score += weight
			}
			else {
				nextEnd++
				score -= weight
			}
		}
		return parts
	}

	/**
	 * Finds the part of a line inside a region, as `inside`
	 * @returns Whether any of it is within a part of the line
	 */
	private findOn({ dx, dy }: Line, region: number, within: Interval) {
		const { values } = this.planes
		const regionEnd = this.regionEnds[region]
		let { from, to } = within
		for (let i = region ? this.regionEnds[region - 1] : 0; i < regionEnd; i += 3) {
			const value = values[i]
			const step = values[i + 1] * dx + values[i + 2] * dy
			if (step > 0) {
				from = Math.max(from, -value / step)
			}
			else if (step < 0) {
				to = Math.min(to, -value / step)
			}
			else if (value <= 0) return false
			if (from >= to) return false
		}
		this.inside.from = from
		this.inside.to = to
		return true
	}
}

/**
 * Finds the best spot for a node along a line. Along a line, a node's score only changes where it
 * enters or leaves the region around another node or link, so the score is worked out for each
 * stretch between those points exactly, rather than at sampled spots.
 */
export default class LineSearch {
	private readonly limits: SearchLimits

	// Buffers reused between searches
	private readonly crossings = new Regions(1)
	/** Where the node would sit on a link, or its own links would cover another node */
	private readonly onLines = new Regions(ON_LINE_PENALTY)
	private readonly free = new FreeStretches()
	private readonly range: Interval = { from: 0, to: 0 }

	/** The area and the point on its lines that the regions were last prepared for */
	private area: SearchArea = null
	private originX = 0
	private originY = 0

	constructor(limits: SearchLimits) {
		this.limits = limits
	}

	/**
	 * The best spot for a node on a line, or null if there is none. Within the stretch with the best
	 * score, the spot nearest where the node would rather be wins.
	 * Nothing around the area may move between searches of the same one.
	 * @param limit The highest score that's still of use; null may be returned when every spot's is higher
	 */
	bestOnLine(node: Point, area: SearchArea, line: Line, limit = Infinity): Spot {
		if (!this.limitTo(area, line)) return null
		if (area !== this.area || line.x !== this.originX || line.y !== this.originY) this.prepare(area, line)

		if (this.onLines.leastScore + this.crossings.leastScore > limit) return null

		// Little of a line is usually free of nodes and other lines, and crossings only matter there
		this.removeNodes(area, line)
		const aim: Aim = { node, line, targets: targetsOn(line, node) }
		let best: Spot = null
		this.crossings.split(this.stretchesOffLines(line, limit), line, limit, parts => {
			for (const part of parts) best = bestInStretch(aim, part, best)
			return best?.score ?? limit
		})
		return best
	}

	/** The free stretches sitting on or covering the fewest lines first, leaving out those that can't be within the limit */
	private stretchesOffLines(line: Line, limit: number): Stretch[] {
		const { free, onLines } = this
		if (limit < ON_LINE_PENALTY) {
			onLines.removeFrom(free, line)
			return free.toList()
		}

		const result: Stretch[] = []
		onLines.split(free.toList(), line, limit, parts => {
			result.push(...parts)
			return limit
		})
		return result.sort((a, b) => a.score - b.score)
	}

	/** Works out the regions around an area for every line through the same point */
	private prepare(area: SearchArea, origin: Point) {
		this.area = area
		this.originX = origin.x
		this.originY = origin.y
		this.onLines.clear()
		this.crossings.clear()
		const around = { x: area.x - origin.x, y: area.y - origin.y, radius: area.radius }
		this.addLinks(area, origin, around)
		this.addOwnLinksOverNodes(area, origin, around)
		this.addCrossings(area, origin, around)
	}

	/** Limits the search to the outline and the area, returning false when they leave nothing of the line */
	private limitTo(area: SearchArea, line: Line) {
		const { range } = this
		range.from = -Infinity
		range.to = Infinity
		if (!clipToDisc(range, line, this.limits.outline)) return false
		if (!clipToDisc(range, line, { x: area.x, y: area.y, radius2: area.radius * area.radius })) return false
		this.free.reset(range)
		return true
	}

	/** Leaves out what's too close to another node */
	private removeNodes(area: SearchArea, { x: ox, y: oy, dx, dy }: Line) {
		const { minSpacing } = this.limits
		const minSpacing2 = minSpacing * minSpacing
		for (const n of area.nodes) {
			const qx = ox - n.x
			const qy = oy - n.y
			const b = qx * dx + qy * dy
			const disc = b * b - (qx * qx + qy * qy - minSpacing2)
			if (disc <= 0) continue
			const reach = Math.sqrt(disc)
			this.free.remove({ from: -b - reach, to: -b + reach })
		}
	}

	/** Own links passing close to another node: beyond it, within the cone it casts from the neighbor */
	private addOwnLinksOverNodes(area: SearchArea, { x: ox, y: oy }: Point, around: Circle) {
		const { lineClearance: clearance } = this.limits
		for (const { neighbor, node } of area.cones) {
			const wx = node.x - neighbor.x
			const wy = node.y - neighbor.y
			const distance = Math.sqrt(wx * wx + wy * wy)
			const ux = wx / distance
			const uy = wy / distance
			const sin = clearance / distance
			const cos = Math.sqrt(1 - sin * sin)
			const leftX = ux * cos - uy * sin
			const leftY = ux * sin + uy * cos
			const rightX = ux * cos + uy * sin
			const rightY = uy * cos - ux * sin
			const px = ox - neighbor.x
			const py = oy - neighbor.y
			const regions = this.onLines
			regions.addPlane(cross(rightX, rightY, px, py), -rightY, rightX)
			regions.addPlane(cross(px, py, leftX, leftY), leftY, -leftX)
			regions.addPlane(px * ux + py * uy - (distance - clearance), ux, uy)
			regions.finishRegion(around)
		}
	}

	/** Too close to a link: a band around it */
	private addLinks(area: SearchArea, { x: ox, y: oy }: Point, around: Circle) {
		const { lineClearance: clearance } = this.limits
		for (const { a, b } of area.links) {
			const ex = b.x - a.x
			const ey = b.y - a.y
			const length = Math.sqrt(ex * ex + ey * ey)
			const ux = ex / length
			const uy = ey / length
			const px = ox - a.x
			const py = oy - a.y
			const distanceAlong = px * ux + py * uy
			const side = cross(ux, uy, px, py)
			const regions = this.onLines
			regions.addPlane(distanceAlong + clearance, ux, uy)
			regions.addPlane(length + clearance - distanceAlong, -ux, -uy)
			regions.addPlane(side + clearance, -uy, ux)
			regions.addPlane(clearance - side, uy, -ux)
			regions.finishRegion(around)
		}
	}

	/** Own links crossing another link: the node is in the link's shadow as seen from the neighbor */
	private addCrossings(area: SearchArea, { x: ox, y: oy }: Point, around: Circle) {
		for (const { neighbor, link } of area.shadows) {
			const ax = link.a.x - neighbor.x
			const ay = link.a.y - neighbor.y
			const bx = link.b.x - neighbor.x
			const by = link.b.y - neighbor.y
			const ex = bx - ax
			const ey = by - ay
			const sign = cross(ax, ay, bx, by) > 0 ? 1 : -1
			const px = ox - neighbor.x
			const py = oy - neighbor.y
			// The far side of the link from the neighbor
			const far = cross(ex, ey, -ax, -ay) > 0 ? -1 : 1
			const regions = this.crossings
			regions.addPlane(sign * cross(ax, ay, px, py), -sign * ay, sign * ax)
			regions.addPlane(sign * cross(px, py, bx, by), sign * by, -sign * bx)
			regions.addPlane(far * cross(ex, ey, px - ax, py - ay), -far * ey, far * ex)
			regions.finishRegion(around)
		}
	}
}

/** What a search is after: the spots on a line nearest where a node would rather be */
interface Aim {
	node: Point
	line: Line
	targets: number[]
}

/**
 * Where on a line a node would rather be: nearest its current spot, or at the preferred
 * distance from the line's point, on either side
 */
function targetsOn({ x, y, dx, dy, preferredDistance }: Line, node: Point) {
	return preferredDistance == null
		? [(node.x - x) * dx + (node.y - y) * dy]
		: [preferredDistance, -preferredDistance]
}

/** The better of the best spot so far and those nearest the targets in a stretch */
function bestInStretch({ node, line, targets }: Aim, { from, to, score }: Stretch, best: Spot) {
	// Keep a little inside the stretch, where the score is sure to hold
	const margin = Math.min(1, (to - from) / 2)
	for (const target of targets) {
		const distance = Math.max(from + margin, Math.min(to - margin, target))
		best = betterSpot(spotOn(line, distance, node, score), best)
	}
	return best
}

/** The spot some distance along a line from its point */
function spotOn(line: Line, distance: number, node: Point, score: number): Spot {
	const x = line.x + distance * line.dx
	const y = line.y + distance * line.dy
	return { x, y, score, move: (x - node.x) ** 2 + (y - node.y) ** 2 }
}

/** Narrows `range` to where a line is inside a disc, returning false when nothing is left */
function clipToDisc(range: Interval, line: Line, center: Disc) {
	const qx = line.x - center.x
	const qy = line.y - center.y
	const along = qx * line.dx + qy * line.dy
	const disc = along * along - (qx * qx + qy * qy - center.radius2)
	if (disc <= 0) return false
	range.from = Math.max(range.from, -along - Math.sqrt(disc))
	range.to = Math.min(range.to, -along + Math.sqrt(disc))
	return range.from < range.to
}
