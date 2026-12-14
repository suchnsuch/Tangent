import { describe, expect, it } from 'vitest'

import { assignGroupColors, filterGraph, type GraphFilter, type GraphFilterSettings, isGraphFilterActive, notesInScope, searchGraph } from './filterGraph'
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

describe('notesInScope', () => {
	const set = new Set(['A.md', 'B.md', 'C.md'])
	const scope = new Set(['B.md', 'C.md', 'Elsewhere.md'])

	it('Should keep the set\'s notes that the scope matches', () => {
		expect(notesInScope(set, scope)).toEqual(new Set(['B.md', 'C.md']))
	})

	it('Should use whichever one there is', () => {
		expect(notesInScope(set, null)).toBe(set)
		expect(notesInScope(null, scope)).toBe(scope)
	})

	it('Should limit nothing without either', () => {
		expect(notesInScope(null, null)).toBeNull()
	})
})

describe('searchGraph', () => {
	const nodes = makeGraph(['Beta.md', 'alpha.md', 'Projects/Gamma.md', 'Projects/Deep/Delta.md', 'Solo.md']).nodes

	it('Should match text against names, ignoring case', () => {
		expect(searchGraph(nodes, 'SOLO')).toEqual(['Solo.md'])
	})

	it('Should only match paths when the text has a slash, so a folder\'s name doesn\'t match all its notes', () => {
		// A user's report: "v" went to Backlinks, as it's in the Views folder
		const notes = makeGraph(['Views/Backlinks.md', 'v0.3.0.md']).nodes
		expect(searchGraph(notes, 'v')).toEqual(['v0.3.0.md'])
		expect(searchGraph(nodes, 'PROJECTS/')).toEqual(['Projects/Deep/Delta.md', 'Projects/Gamma.md'])
	})

	it('Should list the best matches first: exact, then starting with the text, then a word starting with it, then containing it', () => {
		const notes = makeGraph(['Note Previews.md', 'Preview.md', 'Previews Old.md', 'Apreviewed.md']).nodes
		expect(searchGraph(notes, 'preview')).toEqual(['Preview.md', 'Previews Old.md', 'Note Previews.md', 'Apreviewed.md'])
	})

	it('Should list equally good matches in order of name, so stepping through them is predictable', () => {
		expect(searchGraph(nodes, 'a')).toEqual(['alpha.md', 'Beta.md', 'Projects/Deep/Delta.md', 'Projects/Gamma.md'])
	})

	it('Should find nothing for empty text', () => {
		expect(searchGraph(nodes, '')).toEqual([])
		expect(searchGraph(nodes, '   ')).toEqual([])
	})
})

describe('assignGroupColors', () => {
	const nodes = makeGraph(['Both.md', 'Urgent.md', 'Neither.md']).nodes
	const groups = [
		{ members: new Set(['Both.md']), color: 'work' },
		{ members: new Set(['Both.md', 'Urgent.md']), color: 'urgent' }
	]

	it('Should use the first matching group', () => {
		const colors = assignGroupColors(nodes, groups)
		expect(colors.get('Both.md')).toBe('work')
		expect(colors.get('Urgent.md')).toBe('urgent')
	})

	it('Should leave nodes without a group uncolored', () => {
		expect(assignGroupColors(nodes, groups).has('Neither.md')).toBe(false)
	})
})

describe('isGraphFilterActive', () => {
	const defaults: GraphFilterSettings = { showTags: true, showUnresolved: true, orphans: 'show', scope: '', search: '' }

	it('Should be inactive with the defaults, including a scope or search of only spaces', () => {
		expect(isGraphFilterActive(defaults)).toBe(false)
		expect(isGraphFilterActive({ ...defaults, scope: '  ' })).toBe(false)
		expect(isGraphFilterActive({ ...defaults, search: '  ' })).toBe(false)
	})

	it('Should be active when anything is hidden', () => {
		expect(isGraphFilterActive({ ...defaults, showTags: false })).toBe(true)
		expect(isGraphFilterActive({ ...defaults, showUnresolved: false })).toBe(true)
		expect(isGraphFilterActive({ ...defaults, orphans: 'hide' })).toBe(true)
		expect(isGraphFilterActive({ ...defaults, orphans: 'only' })).toBe(true)
		expect(isGraphFilterActive({ ...defaults, scope: 'Notes with #work' })).toBe(true)
	})

	it('Should be active while a search fades the rest of the graph', () => {
		expect(isGraphFilterActive({ ...defaults, search: 'Getting' })).toBe(true)
	})
})
