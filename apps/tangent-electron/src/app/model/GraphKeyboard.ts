import type { GraphEdge, GraphNode } from 'common/graph/graphTypes'
import type { GraphLayout } from 'common/graph/layoutGraph'
import { arrowDirections, neighborInDirection, neighborsOf } from 'common/graph/navigateGraph'
import { WritableStore } from 'common/stores'

/** What keyboard navigation reads from the graph view, and asks of it */
export interface GraphKeyboardContext {
	/** The nodes and edges shown, or null until the graph is built */
	readonly shown: { nodes: GraphNode[], edges: GraphEdge[] }
	readonly layout: GraphLayout
	/** The node under the pointer */
	readonly hoveredId: string
	/** The shown node nearest the center of the view */
	nodeNearestCenter(): string
	/** Pans just enough to keep a node on screen */
	keepInView(id: string): void
	open(id: string): void
}

/**
 * Moving a selection through the graph with the keyboard. The view owns the DOM and drawing;
 * this decides what each key does.
 */
export default class GraphKeyboard {
	private readonly context: GraphKeyboardContext

	readonly selectedId = new WritableStore<string>(null)
	/**
	 * After a key press the keyboard selection owns the highlight until the mouse actually moves,
	 * so nodes sliding under a still pointer while the view pans don't steal it
	 */
	readonly keyboardActive = new WritableStore(false)
	/** A pinned node keeps it and its neighbors highlighted while you explore them */
	readonly pinnedId = new WritableStore<string>(null)

	constructor(context: GraphKeyboardContext) {
		this.context = context
	}

	/** The highlighted node: the selection while the keyboard is in charge, otherwise the hovered node */
	get focusId() {
		return this.keyboardActive.value
			? this.selectedId.value
			: this.context.hoveredId ?? this.selectedId.value
	}

	/** The pinned node, while it's shown: a pin only lasts that long */
	get shownPinId() {
		const id = this.pinnedId.value
		return id != null && this.context.shown?.nodes.some(n => n.id === id) ? id : null
	}

	/** The pinned node and its neighbors: while it's pinned, the arrow keys stay within them */
	private get pinnedNodes() {
		const pin = this.shownPinId
		return pin ? new Set([pin, ...neighborsOf(this.context.shown.edges, pin)]) : null
	}

	/** Pins a node, or unpins it when it's pinned already */
	togglePin(id: string) {
		if (this.shownPinId === id) {
			this.unpin()
			return
		}
		this.pinnedId.set(id)
		// The arrow keys start from the pinned node
		this.selectedId.set(id)
	}

	unpin() {
		this.pinnedId.set(null)
		// The selection was made by pinning or while exploring the pinned node's neighbors, so it goes
		// too; otherwise the highlight would fall back to it whenever nothing is hovered
		this.clearSelection()
	}

	/**
	 * Handles a key press
	 * @returns Whether the key was used, so the view prevents its default
	 */
	keydown(key: string): boolean {
		const { shown, layout } = this.context
		if (!shown || !layout) return false

		if (key === 'Escape') return this.escape()

		const start = this.startingNode()
		if (arrowDirections[key]) {
			this.move(start, key)
			return true
		}
		if (key === 'Enter' && start) {
			this.context.open(start)
			return true
		}
		return false
	}

	/**
	 * The node a key press starts from: whatever is highlighted, i.e. the hovered node unless the
	 * keyboard is already in charge. While a node is pinned, it's that node or one of its neighbors.
	 */
	private startingNode() {
		const start = this.isNavigable(this.focusId) ? this.focusId : null
		const pinned = this.pinnedNodes
		return pinned && !pinned.has(start) ? this.shownPinId : start
	}

	/** The edges the arrows follow: while a node is pinned, they stay within it and its neighbors */
	private get navigableEdges() {
		const { edges } = this.context.shown
		const pinned = this.pinnedNodes
		return pinned ? edges.filter(e => pinned.has(e.from) && pinned.has(e.to)) : edges
	}

	/** Moves the selection with an arrow key */
	private move(start: string, key: string) {
		this.keyboardActive.set(true)
		this.selectNode(start
			? neighborInDirection(this.navigableEdges, this.context.layout, start, arrowDirections[key]) ?? start
			: this.context.nodeNearestCenter())
	}

	/**
	 * Undoes one thing per press. Once nothing is left the key isn't used, so the graph is left.
	 */
	escape(): boolean {
		if (this.shownPinId) {
			this.unpin()
			return true
		}
		// A selection that isn't drawn is skipped, so every press does something you can see
		if (this.isSelectionDrawn()) {
			this.clearSelection()
			return true
		}
		return false
	}

	/** Hands the highlight back to hovering; for when the mouse actually moves */
	pointerMoved() {
		this.keyboardActive.set(false)
	}

	private clearSelection() {
		this.selectedId.set(null)
		this.keyboardActive.set(false)
	}

	private selectNode(id: string) {
		if (!id) return
		this.selectedId.set(id)
		this.context.keepInView(id)
	}

	/** Whether the selection is drawn: it's on a shown node, and no hovered node outshines it */
	private isSelectionDrawn() {
		const id = this.selectedId.value
		return id != null && this.focusId === id && this.isNavigable(id)
	}

	/**
	 * Whether a node is shown and placed, so navigation can start from it. Filters hide nodes, and
	 * until an update a removed node keeps its place in the layout.
	 */
	private isNavigable(id: string) {
		if (id == null || !this.context.layout.has(id)) return false
		return this.context.shown.nodes.some(n => n.id === id)
	}
}
