import { describe, expect, it } from 'vitest'

import type { Point } from 'common/geometry'
import { distanceToSegment, segmentsCross } from './geometry'
import LineSearch, { type Line, ON_LINE_PENALTY, type SearchArea } from './LineSearch'
import { mulberry32 } from './seededRandom'

const minSpacing = 4
const lineClearance = 2

/** An area around a leaf's hub at the origin, with random links and nodes in it */
function makeArea(seed: number): SearchArea {
	const random = mulberry32(seed)
	const point = () => ({ x: random() * 120 - 60, y: random() * 120 - 60 })
	const neighbor = { x: 0, y: 0 }
	const links = Array.from({ length: 12 }, () => ({ a: point(), b: point() }))
	const nodes = Array.from({ length: 12 }, point)
	return {
		x: 0, y: 0, radius: 50,
		nodes,
		links,
		cones: nodes.map(node => ({ neighbor, node })),
		shadows: links.map(link => ({ neighbor, link }))
	}
}

function scoreAt(spot: Point, { nodes, links, cones, shadows }: SearchArea) {
	if (nodes.some(n => Math.sqrt((n.x - spot.x) ** 2 + (n.y - spot.y) ** 2) < minSpacing)) return Infinity
	const onLines = links.filter(({ a, b }) => distanceToSegment(spot.x, spot.y, a, b) < lineClearance).length
		+ cones.filter(({ neighbor, node }) => distanceToSegment(node.x, node.y, spot, neighbor) < lineClearance).length
	return onLines * ON_LINE_PENALTY + shadows.filter(({ neighbor, link }) => segmentsCross(spot, neighbor, link.a, link.b)).length
}

describe('LineSearch among many links and nodes', () => {
	const node = { x: 20, y: 0 }
	const search = new LineSearch({ minSpacing, lineClearance, outline: { x: 0, y: 0, radius2: 100 * 100 } })
	// Lines through two different points, as the regions are worked out once per point
	const lines = [{ x: 0, y: 0 }, node].flatMap(origin => Array.from({ length: 8 }, (_, i): Line => {
		const angle = i / 8 * Math.PI
		return { ...origin, dx: Math.cos(angle), dy: Math.sin(angle), preferredDistance: 20 }
	}))
	const searches = [1, 2, 3, 4, 5].flatMap(seed => {
		const area = makeArea(seed)
		return lines.map(line => ({ area, line, spot: search.bestOnLine(node, area, line) }))
	})

	it('Should find a spot at least as good as any sampled along the line', () => {
		for (const { area, line, spot } of searches) {
			if (spot) expect(spot.score).toBe(scoreAt(spot, area))
			for (let distance = -49.5; distance < 49.5; distance += 0.5) {
				const sample = { x: line.x + distance * line.dx, y: line.y + distance * line.dy }
				if (Math.sqrt(sample.x ** 2 + sample.y ** 2) >= area.radius) continue
				expect(scoreAt(sample, area)).toBeGreaterThanOrEqual(spot?.score ?? Infinity)
			}
		}
	})

	it('Should find the same spot when its score is the limit, and none below that', () => {
		for (const { area, line, spot } of searches) {
			if (!spot) continue
			expect(search.bestOnLine(node, area, line, spot.score)).toEqual(spot)
			expect(search.bestOnLine(node, area, line, spot.score - 1)).toBe(null)
		}
	})
})
