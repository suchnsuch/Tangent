import type { Graph, GraphEdge, GraphNode } from './graphTypes'

export type OrphanMode = 'show' | 'hide' | 'only'

export interface GraphFilter {
	showTags: boolean
	showUnresolved: boolean
	/** When set, only notes with these ids are shown. Tag and unresolved nodes follow the notes they connect to. */
	scope?: Set<string>
	orphans: OrphanMode
}

export interface FilteredGraph extends Graph {
	/** The number of distinct shown neighbors of each shown node */
	degree: Map<string, number>
}

export interface GraphGroup {
	/** Ids of the nodes matching the group's query */
	members: Set<string>
	color: string
}

/** How well a node matches search text: lower is better, and null is no match */
function searchRank(node: GraphNode, search: string, wordStart: RegExp, byPath: boolean): number {
	const name = node.name.toLowerCase()
	if (name === search) return 0
	if (name.startsWith(search)) return 1
	if (wordStart.test(name)) return 2
	if (name.includes(search)) return 3
	if (byPath && node.id.toLowerCase().includes(search)) return 4
	return null
}

/**
 * The nodes matching some text, ignoring case, best first: an exact name, then names starting with
 * the text, then names with a word starting with it, then names containing it, each in order of name.
 * Only names are searched unless the text has a `/`, when paths are too, so that a folder can be found
 * without one letter matching every note in a folder that happens to contain it.
 * Searching finds nodes rather than filtering them, so the rest of the graph stays in view around them.
 * @returns Node ids, or none when the text is empty
 */
export function searchGraph(nodes: GraphNode[], text: string): string[] {
	const search = text?.trim().toLowerCase()
	if (!search) return []
	const byPath = search.includes('/')
	const wordStart = new RegExp('[^\\p{L}\\p{N}]' + search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'u')

	return nodes
		.map(node => ({ node, rank: searchRank(node, search, wordStart, byPath) }))
		.filter(match => match.rank !== null)
		.sort((a, b) => a.rank - b.rank || compareNames(a.node, b.node))
		.map(match => match.node.id)
}

function compareNames(a: GraphNode, b: GraphNode) {
	return a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1)
}

/**
 * Applies a filter to a graph. Orphan status and degree are relative to what the filter shows.
 */
export function filterGraph(graph: Graph, filter: GraphFilter): FilteredGraph {
	const shown = idsShownBy(graph, filter)
	const edges = graph.edges.filter(e => shown.has(e.from) && shown.has(e.to))
	const neighbors = neighborSets(edges)

	// An orphan has no links to other shown nodes
	const nodes = graph.nodes.filter(n => shown.has(n.id) && isInMode(filter.orphans, !neighbors.has(n.id)))
	return {
		nodes,
		edges: filter.orphans === 'only' ? [] : edges,
		degree: new Map(nodes.map(n => [n.id, neighbors.get(n.id)?.size ?? 0]))
	}
}

/**
 * The notes a graph may show: those of its set, if it has one, that its scope matches, if it has
 * one. Null when neither limits it, so every note may be shown.
 */
export function notesInScope(setNotes: Set<string>, scopeNotes: Set<string>): Set<string> {
	if (!setNotes || !scopeNotes) return setNotes ?? scopeNotes
	return new Set([...setNotes].filter(id => scopeNotes.has(id)))
}

/** The ids of the nodes a filter shows, before orphans are considered */
function idsShownBy(graph: Graph, filter: GraphFilter): Set<string> {
	const allowed = graph.nodes.filter(n => isAllowed(n, filter))
	const notes = new Set(allowed.filter(n => n.kind === 'note').map(n => n.id))
	// Tag and unresolved nodes are only shown when a shown note connects to them
	const linked = new Set(graph.edges.filter(e => notes.has(e.from)).map(e => e.to))
	return new Set(allowed.map(n => n.id).filter(id => notes.has(id) || linked.has(id)))
}

function isAllowed(node: GraphNode, filter: GraphFilter) {
	switch (node.kind) {
		case 'note': return !filter.scope || filter.scope.has(node.id)
		case 'tag': return filter.showTags
		case 'unresolved': return filter.showUnresolved
	}
}

function isInMode(mode: OrphanMode, orphan: boolean) {
	return mode === 'show' || orphan === (mode === 'only')
}

/** The nodes each linked node is connected to, in either direction */
function neighborSets(edges: GraphEdge[]): Map<string, Set<string>> {
	const linked = edges.flatMap(e => [e.from, e.to])
	const neighbors = new Map(linked.map(id => [id, new Set<string>()]))
	for (const { from, to } of edges) {
		neighbors.get(from).add(to)
		neighbors.get(to).add(from)
	}
	return neighbors
}

/** The filter as the user sets it, with the scope as its query, and the search */
export interface GraphFilterSettings {
	showTags: boolean
	showUnresolved: boolean
	orphans: OrphanMode
	scope: string
	search: string
}

/** Whether the settings hide or fade any notes, so the controls can show they're in effect */
export function isGraphFilterActive(settings: GraphFilterSettings): boolean {
	return !settings.showTags
		|| !settings.showUnresolved
		|| settings.orphans !== 'show'
		|| settings.scope.trim() !== ''
		|| settings.search.trim() !== ''
}

/**
 * Colors each node by the first group it is a member of. Nodes without a group are left out.
 */
export function assignGroupColors(nodes: GraphNode[], groups: GraphGroup[]): Map<string, string> {
	const colors = new Map<string, string>()
	for (const node of nodes) {
		const group = groups.find(g => g.members.has(node.id))
		if (group) colors.set(node.id, group.color)
	}
	return colors
}
