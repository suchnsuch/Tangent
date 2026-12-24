export type GraphNodeKind = 'note' | 'tag' | 'unresolved'
export type GraphEdgeKind = 'link' | 'embed' | 'tag'

export interface GraphNode {
	/**
	 * The stable identity of the node.
	 * Notes and unresolved nodes use their workspace-relative path (`Folder/Note.md`),
	 * tags use their tag path (`#/PROJECT`).
	 */
	id: string
	kind: GraphNodeKind
	name: string
}

export interface GraphEdge {
	/** The `id` of the source node */
	from: string
	/** The `id` of the target node */
	to: string
	kind: GraphEdgeKind
}

/** Nodes are sorted by `id`; edges by `from`, then `to`, then `kind` */
export interface Graph {
	nodes: GraphNode[]
	edges: GraphEdge[]
}

/**
 * Compares strings by code unit so that ordering never depends on locale
 */
export function compareIds(a: string, b: string) {
	return a < b ? -1 : a > b ? 1 : 0
}

export function compareEdges(a: GraphEdge, b: GraphEdge) {
	return compareIds(a.from, b.from) || compareIds(a.to, b.to) || compareIds(a.kind, b.kind)
}

/**
 * A key identifying an edge by its source, target and kind, e.g. for a set or map of edges.
 * The parts are joined with a newline because note paths and tags never contain one, so two
 * different edges can't make the same key. Without a separator, a link from `A` to `B.md` and one
 * from `AB` to `.md` would get the same key.
 */
export function edgeKey(edge: Pick<GraphEdge, 'from' | 'to' | 'kind'>) {
	return edge.from + '\n' + edge.to + '\n' + edge.kind
}
