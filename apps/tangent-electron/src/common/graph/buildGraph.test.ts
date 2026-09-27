import fs from 'node:fs'
import os from 'node:os'
import nodePath from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

import { IndexData } from 'common/indexing/indexTypes'
import { buildGraph } from './buildGraph'
import { documentationPath, getDocumentationGraph, indexFolder } from './graphTestData'
import type { Graph } from './graphTypes'

const tempFolders: string[] = []

afterAll(() => {
	for (const folder of tempFolders) {
		fs.rmSync(folder, { recursive: true, force: true })
	}
})

/** A temporary folder holding the given files */
function graphFolder(files: Record<string, string>): string {
	const folder = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'tangent-graph-'))
	tempFolders.push(folder)
	for (const [path, contents] of Object.entries(files)) {
		const fullPath = nodePath.join(folder, path)
		fs.mkdirSync(nodePath.dirname(fullPath), { recursive: true })
		fs.writeFileSync(fullPath, contents)
	}
	return folder
}

function graphOf(files: Record<string, string>): Graph {
	return buildGraph(indexFolder(graphFolder(files)))
}

describe('buildGraph', () => {
	it('Should create a link edge between linked notes', () => {
		const graph = graphOf({
			'A.md': 'See [[B]].',
			'B.md': 'Nothing here.'
		})

		expect(graph.nodes.map(n => [n.id, n.kind])).toEqual([['A.md', 'note'], ['B.md', 'note']])
		expect(graph.edges).toEqual([
			{ from: 'A.md', to: 'B.md', kind: 'link' }
		])
	})

	it('Should create an embed edge for embeds', () => {
		const graph = graphOf({
			'A.md': '![[B]]',
			'B.md': ''
		})

		expect(graph.edges.map(e => [e.from, e.to, e.kind])).toEqual([['A.md', 'B.md', 'embed']])
	})

	it('Should point header links at the note', () => {
		const graph = graphOf({
			'A.md': 'See [[B#Section]].',
			'B.md': '# Section'
		})

		expect(graph.nodes.map(n => n.id)).toEqual(['A.md', 'B.md'])
		expect(graph.edges.map(e => [e.from, e.to])).toEqual([['A.md', 'B.md']])
	})

	it('Should merge duplicate links into one edge', () => {
		const graph = graphOf({
			'A.md': '[[B]] and [[B]]\nand [[B#Section]]',
			'B.md': ''
		})

		expect(graph.edges.map(e => [e.from, e.to, e.kind])).toEqual([['A.md', 'B.md', 'link']])
	})

	it('Should keep both directions of mutual links', () => {
		const graph = graphOf({
			'A.md': '[[B]]',
			'B.md': '[[A]]'
		})

		expect(graph.edges.map(e => [e.from, e.to])).toEqual([['A.md', 'B.md'], ['B.md', 'A.md']])
	})

	it('Should create tag nodes and tag edges', () => {
		const graph = graphOf({
			'A.md': 'Part of #project'
		})

		expect(graph.nodes).toContainEqual({ id: '#/PROJECT', kind: 'tag', name: '#project' })
		expect(graph.edges.map(e => [e.from, e.to, e.kind])).toEqual([['A.md', '#/PROJECT', 'tag']])
	})

	it('Should create unresolved nodes for links to missing notes', () => {
		const graph = graphOf({
			'A.md': 'See [[Missing]].'
		})

		expect(graph.nodes).toContainEqual({ id: 'Missing.md', kind: 'unresolved', name: 'Missing' })
		expect(graph.edges.map(e => [e.from, e.to, e.kind])).toEqual([['A.md', 'Missing.md', 'link']])
	})

	it('Should drop unresolved nodes that nothing links to anymore', () => {
		const files = indexFolder(graphFolder({ 'A.md': 'See [[Missing]].' }))
		// The workspace keeps a virtual note until it next cleans up, after its last link was removed
		files.children.push({
			path: nodePath.join(files.path, 'Forgotten.md'),
			name: 'Forgotten',
			fileType: '.md',
			meta: IndexData.blankVirtual()
		})

		expect(buildGraph(files).nodes.map(n => n.id)).toEqual(['A.md', 'Missing.md'])
	})

	it('Should skip notes in hidden folders', () => {
		const graph = graphOf({
			'.hidden/A.md': 'See [[B]].',
			'B.md': ''
		})

		expect(graph.nodes.map(n => n.id)).toEqual(['B.md'])
		expect(graph.edges).toEqual([])
	})

	it('Should include notes with any note extension', () => {
		const graph = graphOf({
			'A.mdx': 'See [[B]].',
			'B.md': ''
		})

		expect(graph.nodes.map(n => n.id)).toEqual(['A.mdx', 'B.md'])
		expect(graph.edges.map(e => [e.from, e.to])).toEqual([['A.mdx', 'B.md']])
	})

	it('Should use workspace-relative ids and skip self links and attachments', () => {
		const graph = graphOf({
			'Folder/A.md': '[[#Local header]] [[B]] ![[image.png]]\n# Local header',
			'B.md': '',
			'image.png': ''
		})

		expect(graph.nodes.map(n => n.id)).toEqual(['B.md', 'Folder/A.md'])
		expect(graph.edges.map(e => [e.from, e.to])).toEqual([['Folder/A.md', 'B.md']])
	})

	it('Should sort nodes and edges by id', () => {
		const graph = graphOf({
			'C.md': '[[B]] [[A]]',
			'A.md': '[[C]]',
			'B.md': ''
		})

		expect(graph.nodes.map(n => n.id)).toEqual(['A.md', 'B.md', 'C.md'])
		expect(graph.edges.map(e => [e.from, e.to])).toEqual([['A.md', 'C.md'], ['C.md', 'A.md'], ['C.md', 'B.md']])
	})

	it('Should include every note in the Documentation folder', () => {
		const graph = getDocumentationGraph()
		const noteCount = fs.readdirSync(documentationPath, { recursive: true })
			.filter(p => String(p).endsWith('.md'))
			.length

		expect(graph.nodes.filter(n => n.kind === 'note')).toHaveLength(noteCount)
		expect(graph.edges.length).toBeGreaterThan(300)
	})
})
