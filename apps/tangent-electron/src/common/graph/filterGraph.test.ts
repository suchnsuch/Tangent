import { describe, expect, it } from 'vitest'

import { filterGraph, type GraphFilter } from './filterGraph'
import { makeGraph } from './graphTestData'

function filter(overrides: Partial<GraphFilter> = {}): GraphFilter {
	return { showTags: true, showUnresolved: true, orphans: 'show', ...overrides }
}

const ids = (items: { id: string }[]) => items.map(i => i.id)

describe('filterGraph', () => {
	const graph = makeGraph(
		['#/PROJECT', 'A.md', 'B.md', 'Missing.md', 'Projects/C.md', 'Projects/Deep/D.md', 'Solo.md', 'Tagged.md'],
		[
			['A.md', 'B.md'],
			['A.md', 'Missing.md'],
			['B.md', 'Projects/C.md'],
			['Projects/C.md', 'Projects/Deep/D.md'],
			['Tagged.md', '#/PROJECT', 'tag']
		]
	)
	graph.nodes.find(n => n.id === '#/PROJECT').kind = 'tag'
	graph.nodes.find(n => n.id === 'Missing.md').kind = 'unresolved'

	it('Should show everything by default', () => {
		const result = filterGraph(graph, filter())
		expect(result.nodes).toHaveLength(graph.nodes.length)
		expect(result.edges).toHaveLength(graph.edges.length)
	})

	it('Should remove tag nodes and edges when tags are hidden', () => {
		const result = filterGraph(graph, filter({ showTags: false }))
		expect(result.nodes.some(n => n.kind === 'tag')).toBe(false)
		expect(result.edges.some(e => e.kind === 'tag')).toBe(false)
	})

	it('Should remove unresolved nodes and their edges when unresolved links are hidden', () => {
		const result = filterGraph(graph, filter({ showUnresolved: false }))
		expect(result.nodes.some(n => n.kind === 'unresolved')).toBe(false)
		expect(result.edges.some(e => e.to === 'Missing.md')).toBe(false)
	})

	it('Should only keep links between scoped notes', () => {
		const result = filterGraph(graph, filter({ scope: new Set(['Projects/C.md', 'Projects/Deep/D.md']) }))
		expect(ids(result.nodes)).toEqual(['Projects/C.md', 'Projects/Deep/D.md'])
		expect(result.edges.map(e => [e.from, e.to])).toEqual([['Projects/C.md', 'Projects/Deep/D.md']])
	})

	it('Should keep tag and unresolved nodes connected to scoped notes', () => {
		const result = filterGraph(graph, filter({ scope: new Set(['A.md', 'Tagged.md']) }))
		expect(ids(result.nodes)).toEqual(['#/PROJECT', 'A.md', 'Missing.md', 'Tagged.md'])
	})

	// The orphans a filter finds, as the only mode shows them
	const orphansOf = (overrides: Partial<GraphFilter> = {}) => ids(filterGraph(graph, filter({ ...overrides, orphans: 'only' })).nodes)

	it('Should treat a note with no connections as an orphan', () => {
		expect(orphansOf()).toEqual(['Solo.md'])
	})

	it('Should treat a tag-only note as an orphan only while tags are hidden', () => {
		expect(orphansOf()).not.toContain('Tagged.md')
		expect(orphansOf({ showTags: false })).toContain('Tagged.md')
	})

	it('Should ignore links outside the scope when finding orphans', () => {
		expect(orphansOf({ scope: new Set(['Projects/Deep/D.md', 'Solo.md']) })).toEqual(['Projects/Deep/D.md', 'Solo.md'])
	})

	it('Should remove orphans in hide mode', () => {
		const result = filterGraph(graph, filter({ orphans: 'hide' }))
		expect(ids(result.nodes)).not.toContain('Solo.md')
		expect(result.nodes).toHaveLength(graph.nodes.length - 1)
	})

	it('Should show only orphans, and no edges, in only mode', () => {
		const result = filterGraph(graph, filter({ orphans: 'only', showTags: false }))
		expect(ids(result.nodes)).toEqual(['Solo.md', 'Tagged.md'])
		expect(result.edges).toEqual([])
	})

	it('Should count distinct neighbors as degree', () => {
		const degreeGraph = makeGraph(['A.md', 'B.md', 'C.md'], [
			['A.md', 'B.md', 'link'],
			['A.md', 'B.md', 'embed'],
			['C.md', 'A.md']
		])
		const result = filterGraph(degreeGraph, filter())
		expect(result.degree.get('A.md')).toBe(2)
		expect(result.degree.get('B.md')).toBe(1)
	})
})
