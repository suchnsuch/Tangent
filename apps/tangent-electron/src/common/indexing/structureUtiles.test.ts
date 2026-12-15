import { describe, test, expect } from 'vitest'

import { type StructureData, StructureType } from './indexTypes'
import { diffStructure, getLinkContexts } from './structureUtils'
import { DirectoryStore, type TreeNode } from 'common/trees'

describe('diffStructure()', () => {
	test('Adding new items', () => {
		const prev: StructureData[] = []
		const next: StructureData[] = [
			{
				type: StructureType.Link,
				href: 'Foo',
				form: 'wiki',
				start: 80,
				end: 100,
				to: 'the moon'
			},
			{
				type: StructureType.Header,
				level: 1,
				text: 'I am a header',
				start: 101,
				end: 120,
			}
		]

		const result = diffStructure(prev, next)

		expect(result.removed).toEqual([])
		expect(result.added).toEqual(next)
	})

	test('Adding new items to an existing set', () => {
		const prev: StructureData[] = [
			{
				type: StructureType.Header,
				level: 1,
				text: 'I am a header',
				start: 101,
				end: 120
			}
		]

		const next: StructureData[] = [
			{
				type: StructureType.Link,
				href: 'Foo',
				form: 'wiki',
				start: 80,
				end: 100,
				to: 'the moon'
			},
			{
				type: StructureType.Header,
				level: 1,
				text: 'I am a header',
				start: 101,
				end: 120
			},
			{
				type: StructureType.Header,
				level: 2,
				text: 'I am a sub-header',
				start: 140,
				end: 160
			}
		]

		const result = diffStructure(prev, next)

		expect(result.removed).toEqual([])
		expect(result.added).toEqual([next[0], next[2]])
	})

	test('Swapping one set for another', () => {
		const prev: StructureData[] = [
			{
				type: StructureType.Header,
				level: 1,
				text: 'I am a header',
				start: 101,
				end: 120
			}
		]

		const next: StructureData[] = [
			{
				type: StructureType.Link,
				href: 'Foo',
				form: 'wiki',
				start: 80,
				end: 100,
				to: 'the moon'
			},
			{
				type: StructureType.Header,
				level: 2,
				text: 'I am a sub-header',
				start: 140,
				end: 160
			}
		]

		const result = diffStructure(prev, next)

		expect(result.removed).toEqual(prev)
		expect(result.added).toEqual(next)
	})

	test('Mixed changes with matching links', () => {
		const prev: StructureData[] = [
			{
				type: StructureType.Link,
				href: 'Foo',
				form: 'wiki',
				start: 80,
				end: 100,
				to: 'the moon'
			},
		]

		const next: StructureData[] = [
			{
				type: StructureType.Link,
				href: 'Foo',
				form: 'wiki',
				start: 10,
				end: 15,
				to: 'the moon'
			},
			{
				type: StructureType.Link,
				href: 'Foo',
				form: 'wiki',
				start: 80,
				end: 100,
				to: 'the moon'
			}
		]

		const result = diffStructure(prev, next)

		expect(result.removed).toEqual([])
		// This is technically "wrong" but expected for now
		expect(result.added).toEqual([next[1]])
	})
})

describe('getLinkContexts()', () => {
	function makeStore(contexts: string[]) {
		const target: TreeNode = { name: 'B', path: 'root/B.md', fileType: '.md' }
		const source: TreeNode = {
			name: 'A',
			path: 'root/A.md',
			fileType: '.md',
			meta: {
				uuid: '',
				structure: contexts.map((context, index) => ({
					type: StructureType.Link,
					form: 'wiki',
					href: 'B',
					start: index,
					end: index + 1,
					to: target.path,
					context
				}))
			}
		}
		const store = new DirectoryStore({ name: 'root', path: 'root', fileType: 'folder', children: [source, target] })
		return { store, source, target }
	}

	test('Lists the lines linking one note to another', () => {
		const { store, source, target } = makeStore(['See [[B]] for more.', 'Also [[B]].'])
		expect(getLinkContexts(store, source, target).map(l => l.context)).toEqual(['See [[B]] for more.', 'Also [[B]].'])
	})

	test('Leaves out lines that are only the link', () => {
		const { store, source, target } = makeStore(['[[B]]', '  [[B]]  ', 'Read [[B]].'])
		expect(getLinkContexts(store, source, target).map(l => l.context)).toEqual(['Read [[B]].'])
	})

	test('Lists each line once', () => {
		const { store, source, target } = makeStore(['[[B]] and [[B]]', '[[B]] and [[B]]'])
		expect(getLinkContexts(store, source, target)).toHaveLength(1)
	})

	test('Lists nothing for notes without links', () => {
		const { store, target } = makeStore([])
		expect(getLinkContexts(store, target, target)).toEqual([])
	})
})
