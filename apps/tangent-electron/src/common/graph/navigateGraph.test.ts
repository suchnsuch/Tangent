import { describe, expect, it } from 'vitest'

import { getDocumentationGraph, makeGraph } from './graphTestData'
import { type GraphLayout, layoutGraph } from './layoutGraph'
import { arrowDirections, findIslands, nearestInDirection, neighborInDirection, neighborsOf } from './navigateGraph'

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

describe('findIslands', () => {
	it('Should put linked nodes in one island and each unlinked node in its own', () => {
		const islands = findIslands(graph.nodes.map(n => n.id), graph.edges)
		const center = islands.get('Center.md')
		for (const id of ['Up.md', 'Down.md', 'Left.md', 'FarRight.md', 'NearRight.md']) {
			expect(islands.get(id)).toBe(center)
		}
		expect(islands.get('Unlinked.md')).not.toBe(center)
	})

	it('Should ignore links to nodes that aren\'t given, e.g. filtered out', () => {
		const islands = findIslands(['Up.md', 'Down.md'], graph.edges)
		expect(islands.get('Up.md')).not.toBe(islands.get('Down.md'))
	})
})

describe('neighborsOf', () => {
	it('Should follow links in both directions, once each', () => {
		expect(neighborsOf(graph.edges, 'Center.md').sort()).toEqual(['Down.md', 'FarRight.md', 'Left.md', 'NearRight.md', 'Up.md'])
		expect(neighborsOf(graph.edges, 'Down.md')).toEqual(['Center.md'])
		expect(neighborsOf(graph.edges, 'Unlinked.md')).toEqual([])
	})
})

describe('nearestInDirection', () => {
	// Center and its neighbors, as when aiming around Center
	const cluster = ['Center.md', ...neighborsOf(graph.edges, 'Center.md')]
	const step = (from: string, key: string) => nearestInDirection(cluster, layout, from, arrowDirections[key])

	it('Should reach a neighbor the plain arrows never pick, one step at a time', () => {
		// NearRight always wins to the right of Center, but FarRight is the next step on
		expect(step('Center.md', 'ArrowRight')).toBe('NearRight.md')
		expect(step('NearRight.md', 'ArrowRight')).toBe('FarRight.md')
	})

	it('Should step back the same way, to the node it started from', () => {
		expect(step('FarRight.md', 'ArrowLeft')).toBe('NearRight.md')
		expect(step('NearRight.md', 'ArrowLeft')).toBe('Center.md')
	})

	it('Should look at everything on that side, not only in line with it', () => {
		// Down is well off to the side of Left, but still to its right
		expect(step('Left.md', 'ArrowDown')).toBe('Down.md')
	})

	it('Should only choose among the given nodes, and stop at the edge', () => {
		expect(step('Center.md', 'ArrowRight')).not.toBe('Unlinked.md')
		expect(step('FarRight.md', 'ArrowRight')).toBeNull()
	})

	it('Should reach every neighbor of every node in the Documentation graph', () => {
		const documentation = getDocumentationGraph()
		const documentationLayout = layoutGraph(documentation)
		const unreachable: string[] = []
		for (const { id } of documentation.nodes) {
			const neighbors = neighborsOf(documentation.edges, id)
			const candidates = [id, ...neighbors]
			// Every node the arrow keys can step to, one press at a time, while aiming around `id`
			const reached = new Set([id])
			const queue = [id]
			while (queue.length) {
				const from = queue.pop()
				for (const direction of Object.values(arrowDirections)) {
					const next = nearestInDirection(candidates, documentationLayout, from, direction)
					if (next && !reached.has(next)) {
						reached.add(next)
						queue.push(next)
					}
				}
			}
			for (const neighbor of neighbors) {
				if (!reached.has(neighbor)) unreachable.push(`${neighbor} from ${id}`)
			}
		}
		expect(unreachable).toEqual([])
	})
})
