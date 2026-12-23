import { describe, expect, it } from 'vitest'

import { StructureType } from 'common/indexing/indexTypes'
import IndexTreeStore from 'common/indexing/IndexTreeStore'
import type { TreeNode } from 'common/trees'
import { createContentIdMatcher, getMediaCustomizationsFromText, linkTextFromLink, matchMarkdownLink, matchWikiLink, resolveLink } from './links'
import { safeHeaderLine } from './header'

describe('Wiki Links', () => {
	it('Should work for the basics', () => {
		expect(matchWikiLink('[[File Name]]')).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 13,
			form: 'wiki',
			href: 'File Name'
		})
	})

	it('Should allow for custom text', () => {
		expect(matchWikiLink('[[File Name|my text]]')).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 21,
			form: 'wiki',
			href: 'File Name',
			text: 'my text'
		})
	})

	it('Should allow for header links', () => {
		expect(matchWikiLink('[[File Name#My Header]]')).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 23,
			form: 'wiki',
			href: 'File Name',
			content_id: 'My Header'
		})
	})

	it('Should allow for header links all alone', () => {
		expect(matchWikiLink('[[#My Header]]')).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 14,
			form: 'wiki',
			href: '',
			content_id: 'My Header'
		})
	})

	it('Should allow for header and custom text', () => {
		expect(matchWikiLink('[[File Name#My Header|my text]]')).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 31,
			form: 'wiki',
			href: 'File Name',
			content_id: 'My Header',
			text: 'my text'
		})
	})

	it('Should optionally include format characters', () => {
		expect(matchWikiLink('[[File Name#My Header|my text]]', 0, {
			snipFormatCharacters: false
		})).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 31,
			form: 'wiki',
			href: 'File Name',
			content_id: '#My Header',
			text: '|my text'
		})
	})



	it('Can match names with nested brackets', () => {
		expect(matchWikiLink('[[[Bracket] Name]]')).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 18,
			form: 'wiki',
			href: '[Bracket] Name'
		})
	})

	it('Should not find an unclosed link', () => {
		expect(matchWikiLink('My [[Dead Link', )).toBeNull()
		expect(matchWikiLink('My [[Dead Link]', )).toBeNull()
	})

	it('Can find links later in the string', () => {
		expect(matchWikiLink('Here is a [[File Name]]')).toEqual({
			type: StructureType.Link,
			start: 10,
			end: 23,
			form: 'wiki',
			href: 'File Name'
		})
	})

	it('Offsets the reported index by the provided value', () => {
		expect(matchWikiLink('Here is a [[File Name]]', 10)).toEqual({
			type: StructureType.Link,
			start: 20,
			end: 33,
			form: 'wiki',
			href: 'File Name'
		})
	})

	it('Does not get confused by links later in the string', () => {
		expect(matchWikiLink('[[One Link]] and [[Two Link]]')).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 12,
			form: 'wiki',
			href: 'One Link'
		})
	})

	it('Does not get confused by link text later in the string', () => {
		expect(matchWikiLink('[[One Link]] and [[Two Link|stuff]]')).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 12,
			form: 'wiki',
			href: 'One Link'
		})
	})

	it('Does not get confused by link content ids later in the string', () => {
		expect(matchWikiLink('[[One Link]] and [[Two Link#Header]]')).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 12,
			form: 'wiki',
			href: 'One Link'
		})
	})

	it('Does not get confused by pipes later in the string', () => {
		expect(matchWikiLink('[[One Link]] and a|pipe')).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 12,
			form: 'wiki',
			href: 'One Link'
		})
	})

	it('Does not get confused by hashes later in the string', () => {
		expect(matchWikiLink('[[One Link]] and a #tag')).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 12,
			form: 'wiki',
			href: 'One Link'
		})
	})

	it('Should not match over newlines', () => {
		expect(matchWikiLink('Here is a [[File\nName]]', 10)).toBeNull()
	})

	describe('Incomplete Wiki Links', () => {
		const options = {
			allowIncomplete: true
		}

		it('Should find opening brackets and text', () => {
			expect(matchWikiLink('[[Unclosed Link', 0, options)).toEqual({
				type: StructureType.Link,
				start: 0,
				end: 15,
				form: 'wiki',
				href: 'Unclosed Link',
				complete: false
			})
		})

		it('Does not include trailing newlines', () => {
			expect(matchWikiLink('[[Unclosed link\nof doom', 0, options)).toEqual({
				type: StructureType.Link,
				start: 0,
				end: 15,
				form: 'wiki',
				href: 'Unclosed link',
				complete: false
			})
		})
	})
})

describe('Markdown Links', () => {
	it('should work for basics', () => {
		expect(matchMarkdownLink('[text](link)')).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 12,
			form: 'md',
			text: 'text',
			href: 'link'
		})
	})
	
	it('should work in the middle of a string', () => {
		expect(matchMarkdownLink('foo [text](link) boo')).toEqual({
			type: StructureType.Link,
			start: 4,
			end: 16,
			form: 'md',
			text: 'text',
			href: 'link'
		})
	})

	it('should be able to handle nested brackets within the href', () => {
		expect(matchMarkdownLink('[text](link())')).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 14,
			form: 'md',
			text: 'text',
			href: 'link()'
		})

		expect(matchMarkdownLink('[text](link()thing)')).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 19,
			form: 'md',
			text: 'text',
			href: 'link()thing'
		})

		expect(matchMarkdownLink('[text](link()thing[])')).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 21,
			form: 'md',
			text: 'text',
			href: 'link()thing[]'
		})

		expect(matchMarkdownLink('My [md link](link(with)[brackets])')).toEqual({
			type: StructureType.Link,
			start: 3,
			end: 34,
			form: 'md',
			text: 'md link',
			href: 'link(with)[brackets]'
		})
	})

	// CommonMark feature https://spec.commonmark.org/0.31.2/#example-492
	it('Should handle unbalanced parentheses via angle brackets', () => {
		expect(matchMarkdownLink('[Links with unbalanced parentheses](<https://example.com/test1).html>)')).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 70,
			form: 'md',
			text: 'Links with unbalanced parentheses',
			href: 'https://example.com/test1).html'
		})
	})

	it('Should handle unbalanced parentheses via angle brackets and a header', () => {
		expect(matchMarkdownLink('[Links with unbalanced parentheses](<https://example.com/test1).html#foo>)')).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 74,
			form: 'md',
			text: 'Links with unbalanced parentheses',
			href: 'https://example.com/test1).html',
			content_id: 'foo'
		})
	})

	it('Should handle paired brackets within the text', () => {
		expect(matchMarkdownLink('My [md [link]](with/an/href)')).toEqual({
			type: StructureType.Link,
			start: 3,
			end: 28,
			form: 'md',
			text: 'md [link]',
			href: 'with/an/href'
		})
	})

	it('Should ignore escaped brackets within the text', () => {
		expect(matchMarkdownLink('My [md \\[link\\]](with/an/href)')).toEqual({
			type: StructureType.Link,
			start: 3,
			end: 30,
			form: 'md',
			text: 'md \\[link\\]',
			href: 'with/an/href'
		})
	})

	it('Parses headers to content_id', () => {
		expect(matchMarkdownLink('[text](link#header)')).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 19,
			form: 'md',
			text: 'text',
			href: 'link',
			content_id: 'header'
		})
	})

	it('Parses empty headers', () => {
		expect(matchMarkdownLink('[text](link#)')).toEqual({
			type: StructureType.Link,
			start: 0,
			end: 13,
			form: 'md',
			text: 'text',
			href: 'link',
			content_id: ''
		})
	})

	it('Can extract custom title text', () => {
		expect(matchMarkdownLink('foo [text](link "Title") boo')).toEqual({
			type: StructureType.Link,
			start: 4,
			end: 24,
			form: 'md',
			text: 'text',
			href: 'link',
			title: 'Title'
		})
	})

	it('Supports multi-word titles with escapes', () => {
		expect(matchMarkdownLink('foo [text](link "Title of \\"Doom\\"") boo')).toEqual({
			type: StructureType.Link,
			start: 4,
			end: 36,
			form: 'md',
			text: 'text',
			href: 'link',
			title: 'Title of "Doom"'
		})
	})

	it('Works for empty text', () => {
		expect(matchMarkdownLink('foo [](http://foo.com)')).toEqual({
			type: StructureType.Link,
			start: 4,
			end: 22,
			form: 'md',
			href: 'http://foo.com',
		})
	})
})

describe('Resolving Wiki Links', () => {
	const files: TreeNode = {
		name: 'root',
		path: 'some/root',
		fileType: 'folder',
		children: [
			{
				name: 'Folder',
				path: 'some/root/Folder',
				fileType: 'folder',
				children: [
					{
						name: 'Ends with a period.',
						path: 'some/root/Folder/Ends with a period..md',
						fileType: '.md'
					}
				]
			},
			{
				name: 'Both',
				path: 'some/root/Both.md',
				fileType: '.md'
			},
			{
				name: 'Both.',
				path: 'some/root/Both..md',
				fileType: '.md'
			},
			{
				name: 'No period',
				path: 'some/root/No period.md',
				fileType: '.md'
			}
		]
	}
	const store = new IndexTreeStore({
		files,
		tags: { name: 'tags', names: [], path: '#', fileType: 'folder', children: [] }
	})
	const [folder, both, bothWithPeriod, noPeriod] = files.children

	it('Finds names that end in a period', () => {
		expect(resolveLink(store, { form: 'wiki', href: 'Ends with a period.' })).toBe(folder.children[0])
		expect(resolveLink(store, { form: 'wiki', href: 'Folder/Ends with a period.' })).toBe(folder.children[0])
	})

	it('Does not mix up names with and without a period at the end', () => {
		expect(resolveLink(store, { form: 'wiki', href: 'Both' })).toBe(both)
		expect(resolveLink(store, { form: 'wiki', href: 'Both.' })).toBe(bothWithPeriod)
		expect(resolveLink(store, { form: 'wiki', href: 'No period.' })).toEqual([])
		expect(resolveLink(store, { form: 'wiki', href: 'Ends with a period' })).toEqual([])
	})

	it('Still cleans other characters', () => {
		expect(resolveLink(store, { form: 'wiki', href: 'No period?' })).toBe(noPeriod)
	})
})

describe('Link Text From Link', () => {
	describe('Markdown', () => {
		it('Does the basics', () => {
			expect(linkTextFromLink({
				form: 'md',
				text: 'text',
				href: 'href'
			})).toEqual('[text](href)')
		})
		it('Wraps hrefs with spaces in <>', () => {
			expect(linkTextFromLink({
				form: 'md',
				text: 'text',
				href: 'my cool/place to go'
			})).toEqual('[text](<my cool/place to go>)')

			expect(linkTextFromLink({
				form: 'md',
				text: 'text',
				href: 'href',
				content_id: 'id with space'
			})).toEqual('[text](<href#id with space>)')
		})
	})
})

describe('Content ID Matching', () => {
	it('Can use varying header id forms to match header text', () => {
		expect('My Header'.match(createContentIdMatcher('My Header'))).toBeTruthy()
		expect('My Header'.match(createContentIdMatcher('my header'))).toBeTruthy()
		expect('My Header'.match(createContentIdMatcher('my-header'))).toBeTruthy()
		expect('My Header'.match(createContentIdMatcher('my_header'))).toBeTruthy()
		expect('My Header'.match(createContentIdMatcher('my%20header'))).toBeTruthy()

		expect('My Long Header'.match(createContentIdMatcher('my-long_header'))).toBeTruthy()
	})

	it('Can match to adjacent space-like items', () => {
		expect('My - Separated Header'.match(createContentIdMatcher('My - Separated Header'))).toBeTruthy()
		expect('My - Separated Header'.match(createContentIdMatcher('My-Separated-Header'))).toBeTruthy()
		expect('My - Separated Header'.match(createContentIdMatcher('my_separated_header'))).toBeTruthy()
	})

	it('Trims padded wiki link header ids before matching safe header lines', () => {
		const link = matchWikiLink('[[note#My Header | label]]')
		const matcher = createContentIdMatcher(link.content_id)

		expect(safeHeaderLine('## My Header').match(matcher)).toBeTruthy()
	})

	it('Only hits entire names', () => {
		expect('My Header'.match(createContentIdMatcher('My'))).toBeFalsy()
		expect('My'.match(createContentIdMatcher('My-header'))).toBeFalsy()
		expect(' My Header '.match(createContentIdMatcher('My Header'))).toBeFalsy()
	})

	it('Can select ids with parenthesis', () => {
		expect('My (Parenthetical) Header'.match(createContentIdMatcher('My (Parenthetical) Header'))).toBeTruthy()
	})
})

describe('Link Text Media Customizations', () => {
	it('Can pull a number as a width', () => {
		expect(getMediaCustomizationsFromText('45')).toEqual({ width: 45 })
		expect(getMediaCustomizationsFromText(' 45 ')).toEqual({ width: 45 })
	})
	it('Can pull two numbers as a width and height', () => {
		expect(getMediaCustomizationsFromText('50x60')).toEqual({ width: 50, height: 60 })
	})
	it('Can pull a left/right float', () => {
		expect(getMediaCustomizationsFromText('left')).toEqual({ float: 'left' })
		expect(getMediaCustomizationsFromText('right')).toEqual({ float: 'right' })
	})

	it('Does not pull numbers from complex text', () => {
		expect(getMediaCustomizationsFromText('3050-60-10')).toEqual({})
	})
})
