import { describe, expect, it } from 'vitest'

import { diffGraph, GraphDiff, newlyLinked, newlyOrphaned } from './diffGraph'
import { makeGraph } from './graphTestData'

describe('diffGraph', () => {
	const before = makeGraph(['A.md', 'B.md', 'C.md'], [['A.md', 'B.md'], ['B.md', 'C.md']])

	it('Should be empty when nothing changed', () => {
		expect(GraphDiff.isEmpty(diffGraph(before, before))).toBe(true)
	})

	it('Should list added notes and links', () => {
		const after = makeGraph(
			['A.md', 'B.md', 'C.md', 'D.md', 'E.md', 'F.md'],
			[['A.md', 'B.md'], ['B.md', 'C.md'], ['D.md', 'A.md'], ['E.md', 'F.md']]
		)
		const diff = diffGraph(before, after)
		expect(diff.addedNodes.map(n => n.id)).toEqual(['D.md', 'E.md', 'F.md'])
		expect(diff.addedEdges.map(e => [e.from, e.to])).toEqual([['D.md', 'A.md'], ['E.md', 'F.md']])
		expect(diff.removedNodes).toEqual([])
		expect(diff.removedEdges).toEqual([])
	})

	it('Should summarize changes for the user', () => {
		const after = makeGraph(
			['#/NEW', 'A.md', 'B.md', 'D.md', 'E.md', 'F.md'],
			[['A.md', 'B.md'], ['D.md', 'A.md'], ['E.md', '#/NEW', 'tag']]
		)
		after.nodes[0].kind = 'tag'
		expect(GraphDiff.describe(diffGraph(before, after))).toBe('+3 notes, −1 note, +1 tag, +2 links, −1 link')
	})

	it('Should summarize single changes without plurals', () => {
		const after = makeGraph(['A.md', 'B.md', 'C.md', 'D.md'], [['A.md', 'B.md'], ['B.md', 'C.md'], ['D.md', 'A.md']])
		expect(GraphDiff.describe(diffGraph(before, after))).toBe('+1 note, +1 link')
	})

	it('Should list removed notes and links', () => {
		const after = makeGraph(['A.md', 'B.md'], [['A.md', 'B.md']])
		const diff = diffGraph(before, after)
		expect(diff.removedNodes.map(n => n.id)).toEqual(['C.md'])
		expect(diff.removedEdges.map(e => [e.from, e.to])).toEqual([['B.md', 'C.md']])
		expect(diff.addedNodes).toEqual([])
	})
})

describe('newlyLinked', () => {
	const before = makeGraph(['A.md', 'B.md', 'Empty.md', 'Other.md'], [['A.md', 'B.md']])

	it('Should list notes that had no links and now have some', () => {
		const after = makeGraph(['A.md', 'B.md', 'Empty.md', 'Other.md'], [['A.md', 'B.md'], ['Empty.md', 'A.md']])
		expect(newlyLinked(before, after)).toEqual(['Empty.md'])
	})

	it('Should count links in either direction', () => {
		const after = makeGraph(['A.md', 'B.md', 'Empty.md', 'Other.md'], [['A.md', 'B.md'], ['B.md', 'Empty.md']])
		expect(newlyLinked(before, after)).toEqual(['Empty.md'])
	})

	it('Should leave out new notes and notes that were already linked', () => {
		const after = makeGraph(['A.md', 'B.md', 'Empty.md', 'Other.md', 'New.md'], [['A.md', 'B.md'], ['New.md', 'A.md'], ['B.md', 'Other.md']])
		expect(newlyLinked(before, after)).toEqual(['Other.md'])
	})

	it('Should not count a link from a note to itself', () => {
		const after = makeGraph(['A.md', 'B.md', 'Empty.md', 'Other.md'], [['A.md', 'B.md'], ['Empty.md', 'Empty.md']])
		expect(newlyLinked(before, after)).toEqual([])
	})
})

describe('newlyOrphaned', () => {
	const before = makeGraph(['A.md', 'B.md', 'C.md', 'Empty.md'], [['A.md', 'B.md'], ['B.md', 'C.md']])

	it('Should list notes that had links and now have none', () => {
		const after = makeGraph(['A.md', 'B.md', 'C.md', 'Empty.md'], [['B.md', 'C.md']])
		expect(newlyOrphaned(before, after)).toEqual(['A.md'])
	})

	it('Should leave out removed notes, notes still linked and notes never linked', () => {
		const after = makeGraph(['B.md', 'C.md', 'Empty.md'], [['B.md', 'C.md']])
		expect(newlyOrphaned(before, after)).toEqual([])
	})

	it('Should not count a link from a note to itself', () => {
		const after = makeGraph(['A.md', 'B.md', 'C.md', 'Empty.md'], [['A.md', 'A.md'], ['B.md', 'C.md']])
		expect(newlyOrphaned(before, after)).toEqual(['A.md'])
	})
})
