import paths from 'common/paths'
import { graphFingerprint } from './graphFingerprint'
import { compareEdges, compareIds, edgeKey, type Graph, type GraphEdge, type GraphEdgeKind, type GraphNode, type GraphNodeKind } from './graphTypes'
import type { GraphLayout } from './layoutGraph'

const GRAPH_LAYOUT_VERSION = 1

/** A layout together with the graph it was computed from */
export interface SavedGraphLayout {
	graph: Graph
	layout: GraphLayout
	fingerprint: string
}

/**
 * The JSON shape of `.tangent/generated/graphLayout.json`.
 * The graph is kept so that changes since the last save can be listed.
 */
interface GraphLayoutFile {
	version: number
	fingerprint: string
	/** Node id → [x, y, kind] */
	nodes: { [id: string]: [number, number, GraphNodeKind] }
	/** [from, to, kind] */
	edges: [string, string, GraphEdgeKind][]
}

const nodeKinds: GraphNodeKind[] = ['note', 'tag', 'unresolved']
const edgeKinds: GraphEdgeKind[] = ['link', 'embed', 'tag']

export function createSavedLayout(graph: Graph, layout: GraphLayout): SavedGraphLayout {
	return { graph, layout, fingerprint: graphFingerprint(graph) }
}

export function serializeSavedLayout(saved: SavedGraphLayout): string {
	const file: GraphLayoutFile = {
		version: GRAPH_LAYOUT_VERSION,
		fingerprint: saved.fingerprint,
		nodes: {},
		edges: saved.graph.edges.map(e => [e.from, e.to, e.kind])
	}
	for (const node of saved.graph.nodes) {
		const p = saved.layout.get(node.id)
		if (p) file.nodes[node.id] = [p.x, p.y, node.kind]
	}
	return JSON.stringify(file)
}

/**
 * Parses and validates a saved layout.
 * @returns The saved layout, or null if the text is missing, corrupt or from another version
 */
export function parseSavedLayout(text: string): SavedGraphLayout {
	const file = parseFile(text)
	if (!file || !Object.values(file.nodes).every(isNodeEntry)) return null

	const nodes: GraphNode[] = []
	const layout: GraphLayout = new Map()
	for (const id of Object.keys(file.nodes).sort(compareIds)) {
		const [x, y, kind] = file.nodes[id]
		nodes.push({ id, kind, name: nameFromId(id, kind) })
		layout.set(id, { x, y })
	}

	if (!file.edges.every(entry => isEdgeEntry(entry, layout))) return null
	const edges = file.edges.map(([from, to, kind]): GraphEdge => ({ from, to, kind })).sort(compareEdges)

	const graph = { nodes, edges }
	if (graphFingerprint(graph) !== file.fingerprint) return null

	return { graph, layout, fingerprint: file.fingerprint }
}

/** Parses a file, or gives null when it isn't a layout of this version. Its nodes and edges aren't checked. */
function parseFile(text: string): GraphLayoutFile {
	try {
		const file = JSON.parse(text)
		return isLayoutFile(file) ? file : null
	}
	catch (e) {
		return null
	}
}

function isLayoutFile(file: any): file is GraphLayoutFile {
	return file?.version === GRAPH_LAYOUT_VERSION
		&& typeof file.fingerprint === 'string'
		&& file.nodes && typeof file.nodes === 'object'
		&& Array.isArray(file.edges)
}

function isNodeEntry(entry: any) {
	return Array.isArray(entry) && entry.length === 3
		&& Number.isFinite(entry[0]) && Number.isFinite(entry[1])
		&& nodeKinds.includes(entry[2])
}

function isEdgeEntry(entry: any, layout: GraphLayout) {
	return Array.isArray(entry) && entry.length === 3
		&& layout.has(entry[0]) && layout.has(entry[1])
		&& edgeKinds.includes(entry[2])
}

/**
 * Whether failing to load a layout means a layout was lost and the user should be told.
 * A corrupt file always counts; a missing one only counts once a layout was saved before.
 * @param text The file contents, or null if there was no file
 */
export function isLayoutReset(text: string, hadSavedLayout: boolean) {
	return text !== null || hadSavedLayout
}

/**
 * A display name for a node known only by its id, e.g. one that has since been removed
 */
function nameFromId(id: string, kind: GraphNodeKind) {
	if (kind === 'tag') return '#' + id.substring(2).toLowerCase()
	return paths.basename(id, paths.extname(id))
}

/**
 * Moves saved positions from one id to another when a note or folder is renamed or moved.
 * For a folder, every id inside it moves too.
 */
export function renameInSavedLayout(saved: SavedGraphLayout, oldId: string, newId: string): SavedGraphLayout {
	const folderPrefix = oldId + '/'
	const rename = (id: string) => {
		if (id === oldId) return newId
		return id.startsWith(folderPrefix) ? newId + '/' + id.substring(folderPrefix.length) : id
	}

	const renamedIds = new Set([...saved.layout.keys()].filter(id => rename(id) !== id).map(rename))
	if (!renamedIds.size) return saved

	// A note renamed onto an id that's already there, e.g. that of an unresolved link to it, replaces it
	const isReplaced = (id: string) => renamedIds.has(id) && rename(id) === id

	const layout: GraphLayout = new Map()
	for (const [id, p] of saved.layout) {
		if (!isReplaced(id)) layout.set(rename(id), p)
	}

	const graph: Graph = {
		nodes: saved.graph.nodes
			.filter(n => !isReplaced(n.id))
			.map(n => {
				const id = rename(n.id)
				return id === n.id ? n : { ...n, id, name: nameFromId(id, n.kind) }
			})
			.sort((a, b) => compareIds(a.id, b.id)),
		edges: renamedEdges(saved.graph.edges, rename)
	}

	return createSavedLayout(graph, layout)
}

/** Links between renamed nodes, without any that became the same link or a node's link to itself */
function renamedEdges(edges: GraphEdge[], rename: (id: string) => string) {
	const renamed = edges
		.map(edge => ({ ...edge, from: rename(edge.from), to: rename(edge.to) }))
		.filter(edge => edge.from !== edge.to)
	return [...new Map(renamed.map(edge => [edgeKey(edge), edge])).values()].sort(compareEdges)
}
