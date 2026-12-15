import Logger from 'js-logger'

import { buildGraph, pathToGraphId } from 'common/graph/buildGraph'
import { diffGraph, GraphDiff, newlyLinked, newlyOrphaned } from 'common/graph/diffGraph'
import { graphFingerprint } from 'common/graph/graphFingerprint'
import type { Graph } from 'common/graph/graphTypes'
import { type GraphLayout, layoutGraph } from 'common/graph/layoutGraph'
import { createSavedLayout, isLayoutReset, parseSavedLayout, renameInSavedLayout, type SavedGraphLayout, serializeSavedLayout } from 'common/graph/savedGraphLayout'
import paths from 'common/paths'
import { WritableStore } from 'common/stores'
import type { TreeChange, TreeNode } from 'common/trees'
import type Workspace from './Workspace'

const log = Logger.get('graph')

/** How long the highlight of an update's changes plays, in milliseconds */
const CHANGE_HIGHLIGHT_DURATION = 3000
/** How long a burst of index changes must settle before the graph is refreshed, in milliseconds */
const REFRESH_DELAY = 500
/** How long nodes take to move to their places after reorganizing, in milliseconds */
const REORGANIZE_DURATION = 1000

/** Resolves once the view has had the chance to repaint */
function nextPaint() {
	return new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve)))
}

/** What an update changed, for highlighting */
export interface GraphChange {
	diff: GraphDiff
	/** Nodes that were already there but were placed again, e.g. once they got their first link */
	placedAgain: string[]
	/** Where the removed nodes were, so they can fade out in place */
	removedPositions: GraphLayout
}

/** The workspace's one graph layout, shared by every graph shown in the window */
export default class GraphLayoutState {
	private readonly workspace: Workspace
	/** Whether this window has saved a graph layout before, so a missing layout means it was lost */
	private readonly hasSavedLayout: WritableStore<boolean>

	readonly graph = new WritableStore<Graph>(null)
	readonly layout = new WritableStore<GraphLayout>(null)
	/** What changed since the layout was saved, or null when the layout is current */
	readonly stale = new WritableStore<GraphDiff>(null)
	/** What the last update changed, while its highlight plays */
	readonly recentChange = new WritableStore<GraphChange>(null)
	/** True while nodes move to the places a reorganize gave them */
	readonly reorganizing = new WritableStore(false)
	/** True while a reorganize computes its fresh layout, which takes a moment */
	readonly organizing = new WritableStore(false)

	private saved: SavedGraphLayout = null
	/** The text `saved` was last read from or saved as */
	private savedText: string = null
	/** Renames that `saved` doesn't have yet, by graph id */
	private pendingRenames: { from: string, to: string }[] = []
	private reportReset = false
	private changeTimeout: ReturnType<typeof setTimeout> = null
	private reorganizeTimeout: ReturnType<typeof setTimeout> = null

	private shownCount = 0
	private stopFollowing: () => void = null

	constructor(workspace: Workspace, hasSavedLayout: WritableStore<boolean>) {
		this.workspace = workspace
		this.hasSavedLayout = hasSavedLayout
	}

	/**
	 * Follows the index while a graph is shown, keeping the layout current: updated, or marked stale when
	 * it doesn't update automatically. However many graphs are shown, they share one refresh and save.
	 * @returns A function to call once the graph is no longer shown
	 */
	show() {
		if (++this.shownCount === 1) this.follow()
		return () => {
			if (--this.shownCount === 0) this.stopFollowing()
		}
	}

	private follow() {
		this.refresh()

		let isInitialValue = true
		let timeout: ReturnType<typeof setTimeout> = null
		const unsubscribe = this.workspace.directoryStore.subscribe(() => {
			if (isInitialValue) {
				isInitialValue = false
				return
			}
			if (timeout) clearTimeout(timeout)
			timeout = setTimeout(() => this.refresh(), REFRESH_DELAY)
		})
		this.stopFollowing = () => {
			unsubscribe()
			if (timeout) clearTimeout(timeout)
		}
	}

	/**
	 * Rebuilds the graph from the index without moving anything. When the graph's shape differs
	 * from the saved layout, the layout is marked stale until `update()`, or is updated right away
	 * (placing new nodes only) when the graph updates automatically. Without a saved layout,
	 * a fresh one is computed and saved.
	 */
	async refresh() {
		await this.load()

		const graph = buildGraph(this.workspace.directoryStore.files)
		if (!this.saved) {
			this.updateLayout(graph)
			return
		}

		// Names can change without affecting the layout
		this.graph.set(graph)
		if (graphFingerprint(graph) === this.saved.fingerprint) {
			this.stale.set(null)
		}
		else if (this.workspace.settings.updateGraphAutomatically.value) {
			this.updateAndHighlight(graph)
		}
		else {
			this.stale.set(diffGraph(this.saved.graph, graph))
		}
	}

	/**
	 * Updates the layout to match the index, starting from the saved one, then highlights what changed.
	 * Existing nodes never move; only new ones are placed, whether updating automatically or not.
	 */
	async update() {
		await this.load()
		this.updateAndHighlight(buildGraph(this.workspace.directoryStore.files))
	}

	private updateAndHighlight(graph: Graph) {
		const before = this.saved
		const placedAgain = this.updateLayout(graph)
		if (!before) return

		const diff = diffGraph(before.graph, graph)
		if (GraphDiff.isEmpty(diff)) return
		this.recentChange.set({
			diff,
			placedAgain,
			removedPositions: new Map(diff.removedNodes.map(n => [n.id, before.layout.get(n.id)]))
		})
		if (this.changeTimeout) clearTimeout(this.changeTimeout)
		this.changeTimeout = setTimeout(() => {
			this.recentChange.set(null)
			this.changeTimeout = null
		}, CHANGE_HIGHLIGHT_DURATION)
	}

	/**
	 * Replaces the saved layout with a fresh one, discarding every node's position
	 */
	async reorganize() {
		this.organizing.set(true)
		let graph: Graph
		let layout: GraphLayout
		try {
			// The fresh layout blocks for a moment, so let the view show that it's working first
			await nextPaint()
			graph = buildGraph(this.workspace.directoryStore.files)
			layout = layoutGraph(graph)
		}
		finally {
			this.organizing.set(false)
		}
		this.reorganizing.set(true)
		this.applyLayout(graph, layout)

		if (this.reorganizeTimeout) clearTimeout(this.reorganizeTimeout)
		this.reorganizeTimeout = setTimeout(() => {
			this.reorganizing.set(false)
			this.reorganizeTimeout = null
		}, REORGANIZE_DURATION)
	}

	/** Gets the latest saved layout, as other windows of the workspace save to the same file */
	private async load() {
		const before = this.saved
		const text = await this.workspace.api.graph.loadLayout()
		// A layout made while the file was being read is newer than the one in it
		if (this.saved === before) this.useSavedText(text)
		this.applyRenames()
	}

	private useSavedText(text: string) {
		if (this.saved && text === this.savedText) return

		const saved = parseSavedLayout(text)
		if (saved) {
			this.saved = saved
			this.savedText = text
			this.layout.set(saved.layout)
		}
		else if (!this.saved) {
			this.reportReset = isLayoutReset(text, this.hasSavedLayout.value)
			if (text !== null) log.warn('The saved graph layout was invalid and will be rebuilt')
		}
	}

	private applyRenames() {
		const renames = this.pendingRenames
		this.pendingRenames = []
		if (!this.saved) return

		let saved = this.saved
		for (const { from, to } of renames) saved = renameInSavedLayout(saved, from, to)
		// Another window may have saved the renames already
		if (saved === this.saved) return

		this.saved = saved
		this.layout.set(saved.layout)
		this.save()
	}

	/**
	 * Lays out the graph afresh without a saved layout, and otherwise only places what's new
	 * @returns The existing nodes that were placed again
	 */
	private updateLayout(graph: Graph): string[] {
		const start = performance.now()
		// A note created empty starts out among the orphans; once linked, it's placed like a new one.
		// The other way round, a note that loses its last link moves out to the orphans.
		const placeAgain = this.saved
			? [...newlyLinked(this.saved.graph, graph), ...newlyOrphaned(this.saved.graph, graph)]
			: []
		const layout = layoutGraph(graph, this.saved?.layout, { placeAgain })
		log.info(`Laid out ${graph.nodes.length} nodes in ${Math.round(performance.now() - start)}ms`)
		this.applyLayout(graph, layout)

		if (this.reportReset && graph.nodes.length) {
			this.workspace.api.postMessage({
				type: 'info',
				title: 'Graph Layout Rebuilt',
				message: 'The saved graph layout was missing or unreadable, so it was rebuilt. Nodes may be in new positions.'
			})
		}
		this.reportReset = false
		return placeAgain
	}

	/** Shows and saves a new layout of the graph */
	private applyLayout(graph: Graph, layout: GraphLayout) {
		this.saved = createSavedLayout(graph, layout)
		this.layout.set(layout)
		this.graph.set(graph)
		this.stale.set(null)
		this.save()
	}

	private save() {
		this.savedText = serializeSavedLayout(this.saved)
		this.workspace.api.graph.saveLayout(this.savedText)
		this.hasSavedLayout.set(true)
	}

	/**
	 * Moves saved positions to the new paths of renamed or moved notes and folders
	 */
	async onTreeChange(change: TreeChange) {
		const renames = this.renamesIn(change)
		if (!renames.length) return

		// Whichever load finishes first applies them, so a refresh already loading doesn't place the notes afresh
		this.pendingRenames.push(...renames)
		await this.load()
	}

	/** The old and new graph ids of renamed or moved notes and folders */
	private renamesIn({ moved, replaced }: TreeChange) {
		const root = this.workspace.directoryStore.files.path
		return [
			...(moved ?? []).map(({ oldPath, node }) => ({ oldPath, newPath: node.path })),
			...replaced ?? []
		]
			.map(({ oldPath, newPath }) => ({ from: pathToGraphId(root, oldPath), to: pathToGraphId(root, newPath) }))
			.filter(({ from, to }) => from && to)
	}

	getTreeNode(id: string): TreeNode {
		const store = this.workspace.directoryStore
		if (id.startsWith('#/')) return store.get(id)
		return store.get(paths.join(store.files.path, id))
	}
}
