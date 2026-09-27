import { type ConnectionInfo, IndexData, StructureType } from 'common/indexing/indexTypes'
import { noteExtensionMatch } from 'common/fileExtensions'
import paths, { normalizeSeperators } from 'common/paths'
import { forAllNodes, type TreeNode } from 'common/trees'
import { compareEdges, compareIds, edgeKey, type Graph, type GraphEdge, type GraphEdgeKind, type GraphNode } from './graphTypes'

const TAG_PATH_PREFIX = '#/'

/**
 * Converts an absolute workspace path into a graph node id
 */
export function pathToGraphId(root: string, path: string): string {
	const childPath = paths.getChildPath(root, path)
	if (childPath === false) return null
	return normalizeSeperators(childPath, '/')
}

function edgeKind(connection: ConnectionInfo): GraphEdgeKind {
	switch (connection.type) {
		case StructureType.Embed: return 'embed'
		case StructureType.Tag: return 'tag'
		default: return 'link'
	}
}

/**
 * Builds the full, unfiltered graph from the files tree of an indexed workspace.
 * @param files The root of the workspace files tree, with `meta` populated by the indexer
 */
export function buildGraph(files: TreeNode): Graph {
	const notes = collectNotes(files)
	const { tagNodes, edges } = collectLinks(notes)

	// Unresolved nodes only exist because something links to them; drop any stale ones
	const linkedIds = new Set(edges.map(edge => edge.to))
	const linkedNotes = notes.map(note => note.node).filter(node => node.kind !== 'unresolved' || linkedIds.has(node.id))

	return {
		nodes: [...tagNodes, ...linkedNotes].sort((a, b) => compareIds(a.id, b.id)),
		edges: edges.sort(compareEdges)
	}
}

function isNote(node: TreeNode) {
	return node.fileType !== 'folder' && node.fileType.match(noteExtensionMatch) !== null
}

/** A note's file, and its node in the graph */
interface Note {
	file: TreeNode
	node: GraphNode
}

/** Finds every note in the files tree, and every virtual file standing in for a missing one */
function collectNotes(files: TreeNode): Note[] {
	const notes: Note[] = []
	forAllNodes(files, file => {
		if (file !== files && file.name.startsWith('.')) return false

		const id = isNote(file) && pathToGraphId(files.path, file.path)
		if (!id) return
		const kind = file.meta?.virtual === true ? 'unresolved' : 'note'
		notes.push({ file, node: { id, kind, name: file.name } })
	})
	return notes
}

/** Finds the links between notes, and from notes to the tags they use */
function collectLinks(notes: Note[]) {
	const nodesByPath = new Map(notes.map(({ file, node }) => [file.path, node]))
	const tagNodes = new Map<string, GraphNode>()
	const edges = new Map<string, GraphEdge>()

	// Go through the notes in id order so tag names are deterministic
	const sources = notes
		.filter(note => note.node.kind === 'note')
		.sort((a, b) => compareIds(a.node.id, b.node.id))
	for (const { file, node } of sources) {
		const connections = [...IndexData.outgoingConnections(file.meta)]
			.sort((a, b) => a.start - b.start)

		for (const connection of connections) {
			const target = targetOf(connection, nodesByPath)
			if (!target || target.id === node.id) continue
			if (target.kind === 'tag') addOnce(tagNodes, target.id, target)

			// Repeated connections of the same kind merge into one edge
			const edge: GraphEdge = { from: node.id, to: target.id, kind: edgeKind(connection) }
			addOnce(edges, edgeKey(edge), edge)
		}
	}

	return { tagNodes: [...tagNodes.values()], edges: [...edges.values()] }
}

function addOnce<T>(map: Map<string, T>, key: string, value: T) {
	if (!map.has(key)) map.set(key, value)
}

/** The node a connection points at, or nothing when its target isn't graphed */
function targetOf(connection: ConnectionInfo, nodesByPath: Map<string, GraphNode>): GraphNode {
	const { to, type, href } = connection
	if (type === StructureType.Tag) {
		return to?.startsWith(TAG_PATH_PREFIX) ? { id: to, kind: 'tag', name: '#' + href } : null
	}
	// Header & block links point at the note itself; non-note targets are not graphed
	return nodesByPath.get(to)
}
