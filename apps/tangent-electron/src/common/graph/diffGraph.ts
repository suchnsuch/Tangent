import { pluralize } from 'common/plurals'
import { edgeKey, type Graph, type GraphEdge, type GraphNode } from './graphTypes'

export interface GraphDiff {
	addedNodes: GraphNode[]
	removedNodes: GraphNode[]
	addedEdges: GraphEdge[]
	removedEdges: GraphEdge[]
}

export namespace GraphDiff {
	export function isEmpty(diff: GraphDiff) {
		return diff.addedNodes.length === 0
			&& diff.removedNodes.length === 0
			&& diff.addedEdges.length === 0
			&& diff.removedEdges.length === 0
	}

	/**
	 * Summarizes a diff for the user, e.g. "+3 notes, −1 link".
	 * Unresolved links count as notes, since they are notes that don't exist yet.
	 */
	export function describe(diff: GraphDiff): string {
		const isTag = (n: GraphNode) => n.kind === 'tag'
		const parts: string[] = []
		const add = (count: number, sign: string, plural: string, single: string) => {
			if (count) parts.push(sign + pluralize(count, plural, single))
		}
		add(diff.addedNodes.filter(n => !isTag(n)).length, '+', '$$ notes', '$$ note')
		add(diff.removedNodes.filter(n => !isTag(n)).length, '−', '$$ notes', '$$ note')
		add(diff.addedNodes.filter(isTag).length, '+', '$$ tags', '$$ tag')
		add(diff.removedNodes.filter(isTag).length, '−', '$$ tags', '$$ tag')
		add(diff.addedEdges.length, '+', '$$ links', '$$ link')
		add(diff.removedEdges.length, '−', '$$ links', '$$ link')
		return parts.join(', ')
	}
}

/**
 * Lists the nodes and edges added and removed between two graphs.
 * Nodes are compared by id and edges by source, target and kind.
 */
export function diffGraph(before: Graph, after: Graph): GraphDiff {
	const beforeNodes = new Set(before.nodes.map(n => n.id))
	const afterNodes = new Set(after.nodes.map(n => n.id))
	const beforeEdges = new Set(before.edges.map(edgeKey))
	const afterEdges = new Set(after.edges.map(edgeKey))

	return {
		addedNodes: after.nodes.filter(n => !beforeNodes.has(n.id)),
		removedNodes: before.nodes.filter(n => !afterNodes.has(n.id)),
		addedEdges: after.edges.filter(e => !beforeEdges.has(edgeKey(e))),
		removedEdges: before.edges.filter(e => !afterEdges.has(edgeKey(e)))
	}
}

/**
 * The nodes that had no links before and have some now, e.g. a note created empty whose links
 * were then typed in. Links from a node to itself don't count.
 */
export function newlyLinked(before: Graph, after: Graph): string[] {
	const linkedBefore = linkedIn(before)
	const linkedAfter = linkedIn(after)
	const existedBefore = new Set(before.nodes.map(n => n.id))
	return after.nodes
		.map(n => n.id)
		.filter(id => existedBefore.has(id) && !linkedBefore.has(id) && linkedAfter.has(id))
}

/**
 * The nodes that had links before and have none now, e.g. a note whose only link was deleted.
 * Links from a node to itself don't count.
 */
export function newlyOrphaned(before: Graph, after: Graph): string[] {
	const linkedBefore = linkedIn(before)
	const linkedAfter = linkedIn(after)
	return after.nodes
		.map(n => n.id)
		.filter(id => linkedBefore.has(id) && !linkedAfter.has(id))
}

/** The nodes with a link to or from another node */
function linkedIn(graph: Graph) {
	return new Set(graph.edges.filter(e => e.from !== e.to).flatMap(e => [e.from, e.to]))
}
