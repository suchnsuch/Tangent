import Logger from 'js-logger'

import { buildGraph, pathToGraphId } from 'common/graph/buildGraph'
import { newlyLinked, newlyOrphaned } from 'common/graph/diffGraph'
import { graphFingerprint } from 'common/graph/graphFingerprint'
import type { Graph } from 'common/graph/graphTypes'
import { type GraphLayout, layoutGraph } from 'common/graph/layoutGraph'
import { createSavedLayout, isLayoutReset, parseSavedLayout, renameInSavedLayout, type SavedGraphLayout, serializeSavedLayout } from 'common/graph/savedGraphLayout'
import paths from 'common/paths'
import { WritableStore } from 'common/stores'
import type { TreeChange, TreeNode } from 'common/trees'
import type Workspace from './Workspace'

const log = Logger.get('graph')

/** How long a burst of index changes must settle before the graph is refreshed, in milliseconds */
const REFRESH_DELAY = 500

/** The workspace's one graph layout, shared by every graph shown in the window */
export default class GraphLayoutState {
	private readonly workspace: Workspace
	/** Whether this window has saved a graph layout before, so a missing layout means it was lost */
	private readonly hasSavedLayout: WritableStore<boolean>

	readonly graph = new WritableStore<Graph>(null)
	readonly layout = new WritableStore<GraphLayout>(null)

	private saved: SavedGraphLayout = null
	/** The text `saved` was last read from or saved as */
	private savedText: string = null
	/** Renames that `saved` doesn't have yet, by graph id */
	private pendingRenames: { from: string, to: string }[] = []
	private reportReset = false

	private shownCount = 0
	private stopFollowing: () => void = null

	constructor(workspace: Workspace, hasSavedLayout: WritableStore<boolean>) {
		this.workspace = workspace
		this.hasSavedLayout = hasSavedLayout
	}

	/**
	 * Follows the index while a graph is shown, keeping the layout current. However many graphs are
	 * shown, they share one refresh and save.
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
	 * Rebuilds the graph from the index. When the graph's shape differs from the saved layout, the layout
	 * is updated, starting from the saved one: existing nodes never move, and only new ones are placed.
	 * Without a saved layout, a fresh one is computed and saved.
	 */
	async refresh() {
		await this.load()

		const graph = buildGraph(this.workspace.directoryStore.files)
		if (this.saved && graphFingerprint(graph) === this.saved.fingerprint) {
			// Names can change without affecting the layout
			this.graph.set(graph)
			return
		}
		this.updateLayout(graph)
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

	/** Lays out the graph afresh without a saved layout, and otherwise only places what's new */
	private updateLayout(graph: Graph) {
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
	}

	/** Shows and saves a new layout of the graph */
	private applyLayout(graph: Graph, layout: GraphLayout) {
		this.saved = createSavedLayout(graph, layout)
		this.layout.set(layout)
		this.graph.set(graph)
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
