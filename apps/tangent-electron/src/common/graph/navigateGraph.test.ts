import { describe, expect, it } from 'vitest'

import { makeGraph } from './graphTestData'
import type { GraphLayout } from './layoutGraph'
import { arrowDirections, neighborInDirection, neighborsOf } from './navigateGraph'

// Center at the origin, with neighbors in each direction and one unlinked node close by on the right
const graph = makeGraph(
	['Center.md', 'Up.md', 'Down.md', 'Left.md', 'FarRight.md', 'NearRight.md', 'Unlinked.md'],
	[
		['Center.md', 'Up.md'],
		['Down.md', 'Center.md'],
		['Center.md', 'Left.md'],
		['Center.md', 'FarRight.md'],
		['Center.md', 'NearRight.md']
	]
)
const layout: GraphLayout = new Map([
	['Center.md', { x: 0, y: 0 }],
	['Up.md', { x: 5, y: -50 }],
	['Down.md', { x: -5, y: 60 }],
	['Left.md', { x: -40, y: 0 }],
	['FarRight.md', { x: 100, y: 0 }],
	['NearRight.md', { x: 50, y: 20 }],
	['Unlinked.md', { x: 10, y: 0 }]
])

describe('neighborInDirection', () => {
	const move = (from: string, key: string) => neighborInDirection(graph.edges, layout, from, arrowDirections[key])

	it('Should move to the neighbor in each arrow direction', () => {
		expect(move('Center.md', 'ArrowUp')).toBe('Up.md')
		expect(move('Center.md', 'ArrowDown')).toBe('Down.md')
		expect(move('Center.md', 'ArrowLeft')).toBe('Left.md')
	})

	it('Should follow links in both directions', () => {
		expect(move('Up.md', 'ArrowDown')).toBe('Center.md')
	})

	it('Should prefer the closest neighbor roughly in that direction', () => {
		expect(move('Center.md', 'ArrowRight')).toBe('NearRight.md')
	})

	it('Should never move to a node that isn\'t linked', () => {
		expect(move('Center.md', 'ArrowRight')).not.toBe('Unlinked.md')
	})

	it('Should stay put when no neighbor lies in that direction', () => {
		expect(move('Left.md', 'ArrowLeft')).toBeNull()
		expect(move('Unlinked.md', 'ArrowUp')).toBeNull()
	})
})

describe('neighborsOf', () => {
	it('Should follow links in both directions, once each', () => {
		expect(neighborsOf(graph.edges, 'Center.md').sort()).toEqual(['Down.md', 'FarRight.md', 'Left.md', 'NearRight.md', 'Up.md'])
		expect(neighborsOf(graph.edges, 'Down.md')).toEqual(['Center.md'])
		expect(neighborsOf(graph.edges, 'Unlinked.md')).toEqual([])
	})
})
