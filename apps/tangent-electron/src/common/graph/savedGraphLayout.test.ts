import { describe, expect, it } from 'vitest'

import { diffGraph, GraphDiff } from './diffGraph'
import { makeGraph } from './graphTestData'
import { layoutGraph } from './layoutGraph'
import { createSavedLayout, parseSavedLayout, renameInSavedLayout, serializeSavedLayout } from './savedGraphLayout'

const graph = makeGraph(
	['#/PROJECT', 'A.md', 'Folder/B.md', 'Folder/C.md', 'Missing.md', 'Solo.md'],
	[['A.md', 'Folder/B.md'], ['A.md', 'Missing.md'], ['Folder/B.md', 'Folder/C.md', 'embed'], ['Folder/C.md', '#/PROJECT', 'tag']]
)
graph.nodes[0].kind = 'tag'
graph.nodes[4].kind = 'unresolved'

const saved = createSavedLayout(graph, layoutGraph(graph))

describe('parseSavedLayout', () => {
	it('Should read back exactly what was saved', () => {
		const parsed = parseSavedLayout(serializeSavedLayout(saved))
		expect(parsed.layout).toEqual(saved.layout)
		expect(parsed.fingerprint).toBe(saved.fingerprint)
		expect(GraphDiff.isEmpty(diffGraph(saved.graph, parsed.graph))).toBe(true)
		expect(parsed.graph.nodes.find(n => n.id === '#/PROJECT').kind).toBe('tag')
	})

	it('Should treat missing text as missing', () => {
		expect(parseSavedLayout(null)).toBeNull()
		expect(parseSavedLayout('')).toBeNull()
	})

	it('Should treat invalid JSON as missing', () => {
		expect(parseSavedLayout('{"version": 1, "nodes": {')).toBeNull()
	})

	it('Should treat other versions as missing', () => {
		const file = JSON.parse(serializeSavedLayout(saved))
		file.version = 99
		expect(parseSavedLayout(JSON.stringify(file))).toBeNull()
	})

	it('Should treat invalid positions, kinds and edges as missing', () => {
		const badPosition = JSON.parse(serializeSavedLayout(saved))
		badPosition.nodes['A.md'] = ['x', 0, 'note']
		expect(parseSavedLayout(JSON.stringify(badPosition))).toBeNull()

		const badKind = JSON.parse(serializeSavedLayout(saved))
		badKind.nodes['A.md'][2] = 'planet'
		expect(parseSavedLayout(JSON.stringify(badKind))).toBeNull()

		const danglingEdge = JSON.parse(serializeSavedLayout(saved))
		danglingEdge.edges.push(['A.md', 'Nowhere.md', 'link'])
		expect(parseSavedLayout(JSON.stringify(danglingEdge))).toBeNull()
	})

	it('Should treat a mismatched fingerprint as missing', () => {
		const file = JSON.parse(serializeSavedLayout(saved))
		file.edges.pop()
		expect(parseSavedLayout(JSON.stringify(file))).toBeNull()
	})
})

describe('renameInSavedLayout', () => {
	it('Should move a renamed note\'s position to its new id', () => {
		const renamed = renameInSavedLayout(saved, 'A.md', 'Renamed.md')
		expect(renamed.layout.get('Renamed.md')).toEqual(saved.layout.get('A.md'))
		expect(renamed.layout.has('A.md')).toBe(false)
		expect(renamed.graph.edges.some(e => e.from === 'Renamed.md' && e.to === 'Folder/B.md')).toBe(true)
	})

	it('Should move every note inside a renamed folder', () => {
		const renamed = renameInSavedLayout(saved, 'Folder', 'Moved/Folder')
		expect(renamed.layout.get('Moved/Folder/B.md')).toEqual(saved.layout.get('Folder/B.md'))
		expect(renamed.layout.get('Moved/Folder/C.md')).toEqual(saved.layout.get('Folder/C.md'))
		expect(renamed.layout.has('Folder/B.md')).toBe(false)
	})

	it('Should not list a renamed note as added and removed', () => {
		const renamed = renameInSavedLayout(saved, 'A.md', 'Renamed.md')
		const current = makeGraph(
			['#/PROJECT', 'Folder/B.md', 'Folder/C.md', 'Missing.md', 'Renamed.md', 'Solo.md'],
			[['Renamed.md', 'Folder/B.md'], ['Renamed.md', 'Missing.md'], ['Folder/B.md', 'Folder/C.md', 'embed'], ['Folder/C.md', '#/PROJECT', 'tag']]
		)
		expect(diffGraph(renamed.graph, current).addedNodes).toEqual([])
		expect(diffGraph(renamed.graph, current).removedNodes).toEqual([])
	})

	it('Should keep a round trip through the file valid', () => {
		const renamed = renameInSavedLayout(saved, 'Folder', 'Other')
		expect(parseSavedLayout(serializeSavedLayout(renamed))).not.toBeNull()
	})

	it('Should keep one node, at the renamed note\'s position, when a note is renamed onto an unresolved link', () => {
		// Solo.md becomes Missing.md, which A.md already links to
		const renamed = renameInSavedLayout(saved, 'Solo.md', 'Missing.md')
		expect(renamed.graph.nodes.filter(n => n.id === 'Missing.md')).toEqual([{ id: 'Missing.md', kind: 'note', name: 'Missing' }])
		expect(renamed.layout.get('Missing.md')).toEqual(saved.layout.get('Solo.md'))
		expect(renamed.graph.edges.filter(e => e.to === 'Missing.md')).toHaveLength(1)
		expect(parseSavedLayout(serializeSavedLayout(renamed))).not.toBeNull()
	})

	it('Should leave the layout alone when nothing matches', () => {
		expect(renameInSavedLayout(saved, 'Folder/B', 'X.md')).toBe(saved)
	})
})
