import fs from 'node:fs'
import nodePath from 'node:path'

import { noteExtensionMatch } from 'common/fileExtensions'
import { getTagPath } from 'common/indexing/TagNode'
import IndexTreeStore from 'common/indexing/IndexTreeStore'
import { type ConnectionInfo, IndexData, StructureType } from 'common/indexing/indexTypes'
import { resolveLink } from 'common/markdownModel/links'
import { parseMarkdown } from 'common/markdownModel/parser'
import type { TreeNode } from 'common/trees'
import { buildGraph } from './buildGraph'
import type { Graph, GraphEdge, GraphEdgeKind, GraphNode, GraphNodeKind } from './graphTypes'

export const documentationPath = nodePath.resolve(__dirname, '../../../../../Documentation')

function readTree(path: string, depth: number): TreeNode {
	const stat = fs.statSync(path)
	const extension = nodePath.extname(path)
	const node: TreeNode = {
		path,
		name: nodePath.basename(path, extension),
		fileType: stat.isDirectory() ? 'folder' : extension,
		depth
	}
	if (stat.isDirectory()) {
		// Hidden files and folders are kept, as in the workspace's tree
		node.children = fs.readdirSync(path)
			.sort()
			.map(name => readTree(nodePath.join(path, name), depth + 1))
	}
	return node
}

/**
 * Indexes a folder on disk much like the workspace indexer does, returning the files tree
 */
export function indexFolder(folderPath: string): TreeNode {
	const files = readTree(folderPath, 1)
	const tags: any = { path: '#', name: '#', fileType: 'tag', names: [], children: [] }
	const store = new IndexTreeStore({ files, tags })

	const notes: TreeNode[] = []
	const collect = (node: TreeNode) => {
		if (node.fileType !== 'folder' && node.fileType.match(noteExtensionMatch)) notes.push(node)
		node.children?.forEach(collect)
	}
	collect(files)

	for (const note of notes) {
		const { structure } = parseMarkdown(fs.readFileSync(note.path, 'utf8'), {
			detailedLinks: true,
			filepath: note.path
		})
		note.meta = { uuid: '', structure }
	}

	for (const note of notes) {
		for (const connection of IndexData.outgoingConnections(note.meta)) {
			resolveTestConnection(store, note, connection)
		}
	}

	return files
}

function resolveTestConnection(store: IndexTreeStore<TreeNode, any>, note: TreeNode, connection: ConnectionInfo) {
	if (connection.type === StructureType.Tag) {
		connection.to = getTagPath(connection.href)
		return
	}

	connection.from = note.path
	const result = resolveLink(store, connection)
	if (Array.isArray(result)) {
		const canCreate = connection.form === 'wiki' && connection.href
		if (!result.length && canCreate) {
			connection.to = addUnresolvedNote(store, connection.href)
		}
	}
	else if (result && typeof result !== 'string') {
		connection.to = result.path
	}
}

/**
 * Mirrors the workspace's virtual file creation for unresolved links
 * @returns The path of the virtual file
 */
function addUnresolvedNote(store: IndexTreeStore<TreeNode, any>, href: string) {
	const path = nodePath.join(store.files.path, nodePath.extname(href) ? href : href + '.md')
	if (!store.get(path)) {
		store.add({
			path,
			name: nodePath.basename(path, nodePath.extname(path)),
			fileType: nodePath.extname(path),
			meta: IndexData.blankVirtual()
		})
	}
	return path
}

let documentationGraph: Graph = null

/** The graph of the repo's `Documentation/` folder. Cached; do not mutate. */
export function getDocumentationGraph(): Graph {
	if (!documentationGraph) {
		documentationGraph = buildGraph(indexFolder(documentationPath))
	}
	return documentationGraph
}

/**
 * Builds a small graph by hand. Nodes default to notes; edges default to links.
 * @example makeGraph(['A.md', 'B.md', ['#/TAG', 'tag']], [['A.md', 'B.md'], ['A.md', '#/TAG', 'tag']])
 */
export function makeGraph(
	nodes: (string | [string, GraphNodeKind])[],
	edges: ([string, string] | [string, string, GraphEdgeKind])[] = []
): Graph {
	return {
		nodes: nodes.map(n => {
			const [id, kind] = typeof n === 'string' ? [n, 'note' as GraphNodeKind] : n
			return { id, kind, name: nodePath.basename(id, nodePath.extname(id)) } as GraphNode
		}),
		edges: edges.map(([from, to, kind]) => ({
			from,
			to,
			kind: kind ?? 'link'
		}) as GraphEdge)
	}
}
