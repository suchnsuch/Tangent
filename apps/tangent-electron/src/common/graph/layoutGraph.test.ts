import { describe, expect, it } from 'vitest'

import type { Point } from 'common/geometry'
import { getDocumentationGraph, makeGraph } from './graphTestData'
import type { Graph } from './graphTypes'
import { type GraphLayout, layoutGraph } from './layoutGraph'
import { mulberry32 } from './seededRandom'

function shuffled<T>(items: T[], seed: number): T[] {
	const random = mulberry32(seed)
	const result = items.slice()
	for (let i = result.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1))
		const swap = result[i]
		result[i] = result[j]
		result[j] = swap
	}
	return result
}

function withNote(graph: Graph, id: string, linkTo: string): Graph {
	return {
		nodes: [...graph.nodes, { id, kind: 'note', name: id }],
		edges: [...graph.edges, { from: id, to: linkTo, kind: 'link' }]
	}
}

function withLink(graph: Graph, from: string, to: string): Graph {
	return {
		nodes: graph.nodes,
		edges: [...graph.edges, { from, to, kind: 'link' }]
	}
}

function distance(a: Point, b: Point) {
	return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2)
}

function pairsOf<T>(items: T[]): [T, T][] {
	return items.flatMap((a, i) => items.slice(i + 1).map((b): [T, T] => [a, b]))
}

/** Islands of a graph as lists of ids, using undirected edges */
function islandsOf(graph: Graph): string[][] {
	const neighbors = new Map<string, string[]>(graph.nodes.map(n => [n.id, []]))
	for (const e of graph.edges) {
		neighbors.get(e.from).push(e.to)
		neighbors.get(e.to).push(e.from)
	}
	const seen = new Set<string>()
	const result: string[][] = []
	for (const node of graph.nodes) {
		if (seen.has(node.id)) continue
		const island: string[] = []
		const queue = [node.id]
		seen.add(node.id)
		while (queue.length) {
			const id = queue.pop()
			island.push(id)
			for (const n of neighbors.get(id)) {
				if (!seen.has(n)) {
					seen.add(n)
					queue.push(n)
				}
			}
		}
		result.push(island)
	}
	return result.sort((a, b) => b.length - a.length)
}

function circleOf(layout: GraphLayout, ids: string[]) {
	const points = ids.map(id => layout.get(id))
	const x = points.reduce((s, p) => s + p.x, 0) / points.length
	const y = points.reduce((s, p) => s + p.y, 0) / points.length
	const r = Math.max(...points.map(p => distance(p, { x, y })))
	return { x, y, r }
}

describe('layoutGraph', () => {
	const documentation = getDocumentationGraph()
	const someNote = documentation.nodes.find(n => n.id === 'Getting Started.md').id

	describe('Determinism', () => {
		it('Should give identical output for two fresh layouts', () => {
			expect(layoutGraph(documentation)).toEqual(layoutGraph(documentation))
		})

		it('Should give identical output regardless of input order', () => {
			const reordered: Graph = {
				nodes: shuffled(documentation.nodes, 1),
				edges: shuffled(documentation.edges, 2)
			}
			expect(layoutGraph(reordered)).toEqual(layoutGraph(documentation))
		})

		it('Should seed each starting position from the path alone', () => {
			const small = makeGraph(['A.md', 'B.md'], [['A.md', 'B.md']])
			const larger = makeGraph(['A.md', 'B.md', 'C.md'], [['A.md', 'B.md']])
			// C.md is an orphan and doesn't affect the A–B island, which is centered on the origin
			const a = layoutGraph(small)
			const b = layoutGraph(larger)
			expect(b.get('A.md')).toEqual(a.get('A.md'))
			expect(b.get('B.md')).toEqual(a.get('B.md'))
		})
	})

	describe('Updating', () => {
		const previous = layoutGraph(documentation)

		function expectUnmoved(before: GraphLayout, after: GraphLayout) {
			for (const [id, p] of before) {
				if (after.has(id)) expect(after.get(id)).toEqual(p)
			}
		}

		it('Should not move any existing node when a note is added', () => {
			const next = layoutGraph(withNote(documentation, 'New Note.md', someNote), previous)
			expectUnmoved(previous, next)
			expect(next.has('New Note.md')).toBe(true)
		})

		it('Should place the new note near its neighbor', () => {
			const next = layoutGraph(withNote(documentation, 'New Note.md', someNote), previous)
			const main = circleOf(next, islandsOf(documentation)[0])
			const newNote = next.get('New Note.md')
			expect(distance(newNote, next.get(someNote))).toBeLessThan(distance(newNote, main))
		})

		it('Should move nothing when a link is added between existing notes', () => {
			const notes = documentation.nodes.filter(n => n.kind === 'note')
			const next = layoutGraph(withLink(documentation, notes[10].id, notes[notes.length - 10].id), previous)
			expect(next).toEqual(previous)
		})

		it('Should drop removed nodes and keep the rest in place', () => {
			const next = layoutGraph({
				nodes: documentation.nodes.filter(n => n.id !== someNote),
				edges: documentation.edges.filter(e => e.from !== someNote && e.to !== someNote)
			}, previous)
			expect(next.has(someNote)).toBe(false)
			expectUnmoved(previous, next)
		})

		it('Should be deterministic', () => {
			const next = withNote(documentation, 'New Note.md', someNote)
			expect(layoutGraph(next, previous)).toEqual(layoutGraph(next, previous))
		})

		describe('A new separate island', () => {
			const newIds = ['New A.md', 'New B.md', 'New C.md']
			const withIsland: Graph = {
				nodes: [...documentation.nodes, ...newIds.map(id => ({ id, kind: 'note' as const, name: id }))],
				edges: [
					...documentation.edges,
					{ from: newIds[0], to: newIds[1], kind: 'link' },
					{ from: newIds[1], to: newIds[2], kind: 'link' }
				]
			}
			const next = layoutGraph(withIsland, previous)
			const [main, ...others] = islandsOf(documentation)
			const mainCircle = circleOf(previous, main)
			const orphanIds = others.filter(c => c.length === 1).map(([id]) => id)

			it('Should be placed next to the main island, not outside the orphans', () => {
				const island = circleOf(next, newIds)
				const gapBetweenIslands = distance(island, mainCircle) - island.r - mainCircle.r
				// Beyond both orphan rings, it would be over a hundred units from the main island
				expect(gapBetweenIslands).toBeLessThan(60)
			})

			it('Should not move any linked note', () => {
				for (const island of [main, ...others.filter(c => c.length > 1)]) {
					for (const id of island) expect(next.get(id)).toEqual(previous.get(id))
				}
			})

			it('Should move orphans out of its way', () => {
				const island = circleOf(next, newIds)
				for (const id of orphanIds) {
					expect(distance(next.get(id), island)).toBeGreaterThan(island.r)
				}
			})
		})

		describe('New notes linked to a note in the middle of the graph', () => {
			// A user's report: four new notes linked to Debug and to each other were placed far from Debug,
			// among the orphans. Each note is added in turn, as it would be with Update Graph Automatically.
			const debug = documentation.nodes.find(n => n.id.endsWith('/Debug.md')).id
			const newNote = (i: number) => `Formatting/New Note ${i}.md`
			const newLinks: [string, string[]][] = [
				[newNote(1), [debug]],
				[newNote(2), [debug, newNote(1)]],
				[newNote(3), [newNote(1)]],
				[newNote(4), [newNote(1), debug]]
			]
			const withLinks = (graph: Graph, id: string, targets: string[]): Graph => ({
				nodes: graph.nodes.some(n => n.id === id) ? graph.nodes : [...graph.nodes, { id, kind: 'note', name: id }],
				edges: [...graph.edges, ...targets.map(to => ({ from: id, to, kind: 'link' as const }))]
			})

			// Each note arrives with its links already written
			let arrivingLinked = previous
			let graph = documentation
			for (const [id, targets] of newLinks) {
				graph = withLinks(graph, id, targets)
				arrivingLinked = layoutGraph(graph, arrivingLinked)
			}

			// Each note is created empty, so at first it's an orphan, and its links are typed afterwards
			let createdEmpty = previous
			graph = documentation
			for (const [id, targets] of newLinks) {
				graph = withLinks(graph, id, [])
				createdEmpty = layoutGraph(graph, createdEmpty)
				graph = withLinks(graph, id, targets)
				createdEmpty = layoutGraph(graph, createdEmpty, { placeAgain: [id] })
			}

			for (const [name, next] of [['arriving with their links', arrivingLinked], ['created empty', createdEmpty]] as const) {
				describe(name, () => {
					it('Should place each note close to a note it links to', () => {
						for (const [id, targets] of newLinks) {
							const closest = Math.min(...targets.map(target => distance(next.get(id), next.get(target))))
							// Links in this layout are mostly 10–30 units long; before, notes landed 57–335 away
							expect(closest).toBeLessThan(40)
						}
					})

					it('Should keep each note clear of every other node, orphans included', () => {
						for (const [id] of newLinks) {
							for (const [other, p] of next) {
								if (other !== id) expect(distance(next.get(id), p)).toBeGreaterThanOrEqual(9.9)
							}
						}
					})

					it('Should not move any existing node', () => {
						expectUnmoved(previous, next)
					})
				})
			}
		})
	})

	describe('Performance', () => {
		it('Should lay out the Documentation graph fresh in under 2 seconds', () => {
			layoutGraph(documentation)
			const start = performance.now()
			layoutGraph(documentation)
			const elapsed = performance.now() - start
			// The target is 200ms; only more than 2 seconds fails
			if (elapsed > 200) console.warn(`Fresh layout took ${Math.round(elapsed)}ms, over the 200ms target`)
			expect(elapsed).toBeLessThan(2000)
		})

		it('Should update the Documentation graph in under a second', () => {
			const previous = layoutGraph(documentation)
			const next = withNote(documentation, 'New Note.md', someNote)
			layoutGraph(next, previous)
			const start = performance.now()
			layoutGraph(next, previous)
			const elapsed = performance.now() - start
			// The target is 50ms, which a busy machine can miss; only more than a second fails
			if (elapsed > 50) console.warn(`Updating the layout took ${Math.round(elapsed)}ms, over the 50ms target`)
			expect(elapsed).toBeLessThan(1000)
		})
	})

	describe('Islands and orphans', () => {
		const graph = makeGraph(
			['A.md', 'B.md', 'C.md', 'D.md', 'E.md', 'F.md', 'G.md', 'H.md', 'O1.md', 'O2.md', 'O3.md', 'O4.md', 'O5.md', 'O6.md'],
			[
				['A.md', 'B.md'], ['B.md', 'C.md'], ['C.md', 'D.md'], ['D.md', 'A.md'], ['A.md', 'C.md'],
				['E.md', 'F.md'], ['F.md', 'G.md'],
				['H.md', 'A.md']
			]
		)

		function checkPlacement(layout: GraphLayout, graph: Graph) {
			const [largest, ...rest] = islandsOf(graph)
			const islands = [largest, ...rest.filter(c => c.length > 1)].map(c => circleOf(layout, c))
			const orphans = rest.filter(c => c.length === 1).map(c => layout.get(c[0]))

			for (const orphan of orphans) {
				expect(distance(orphan, islands[0])).toBeGreaterThan(islands[0].r)
			}
			for (const [a, b] of pairsOf(orphans)) {
				expect(distance(a, b)).toBeGreaterThan(1)
			}
			for (const [a, b] of pairsOf(islands)) {
				expect(distance(a, b)).toBeGreaterThan(a.r + b.r)
			}
		}

		it('Should place orphans outside the largest island without overlapping', () => {
			checkPlacement(layoutGraph(graph), graph)
		})

		it('Should spread a few orphans around the whole graph rather than to one side', () => {
			// A large island with only a handful of orphans, which fill only part of their ring
			const islandIds = Array.from({ length: 40 }, (_, i) => `Note ${String(i).padStart(2, '0')}.md`)
			const orphanIds = ['Orphan 1.md', 'Orphan 2.md', 'Orphan 3.md', 'Orphan 4.md']
			const graph = makeGraph([...islandIds, ...orphanIds], islandIds.slice(1).map((id, i) => [islandIds[i], id]))
			const layout = layoutGraph(graph)
			const main = circleOf(layout, islandIds)
			const angles = orphanIds
				.map(id => Math.atan2(layout.get(id).y - main.y, layout.get(id).x - main.x))
				.sort((a, b) => a - b)
			const gaps = angles.map((a, i) => (i + 1 < angles.length ? angles[i + 1] : angles[0] + 2 * Math.PI) - a)
			// Four orphans spread evenly leave gaps of a quarter circle; bunched together, one gap is nearly the whole circle
			expect(Math.max(...gaps)).toBeLessThan(Math.PI)
		})

		it('Should keep islands apart in the Documentation graph', () => {
			checkPlacement(layoutGraph(documentation), documentation)
		})

		it('Should place new orphans and islands in free space during an update', () => {
			const previous = layoutGraph(graph)
			const next = makeGraph(
				[...graph.nodes.map(n => n.id), 'O7.md', 'X.md', 'Y.md'],
				[...graph.edges.map(e => [e.from, e.to] as [string, string]), ['X.md', 'Y.md']]
			)
			checkPlacement(layoutGraph(next, previous), next)
		})
	})
})
