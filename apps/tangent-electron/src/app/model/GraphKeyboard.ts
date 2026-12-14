import type { GraphEdge, GraphNode } from 'common/graph/graphTypes'
import type { GraphLayout } from 'common/graph/layoutGraph'
import { arrowDirections, nearestInDirection, neighborInDirection, neighborsOf } from 'common/graph/navigateGraph'
import { isMac } from 'common/platform'
import { WritableStore } from 'common/stores'

/**
 * Aiming while a modifier key is held: the arrows move `target`, marked with a ring, and letting go
 * of the key moves there. With Shift (`neighbor`), the aim stays among `origin` and its neighbors;
 * with Mod (`island`), it goes to the nearest node of another island.
 */
export interface GraphAim {
	mode: 'neighbor' | 'island'
	/** The node aiming started from */
	origin: string
	target: string
}

/** The modifier keys held with a key press */
export interface GraphKeyModifiers {
	shift?: boolean
	/** Cmd on macOS, Ctrl elsewhere */
	mod?: boolean
}

/** What keyboard navigation reads from the graph view, and asks of it */
export interface GraphKeyboardContext {
	/** The nodes and edges shown, or null until the graph is built */
	readonly shown: { nodes: GraphNode[], edges: GraphEdge[] }
	readonly layout: GraphLayout
	/** Which island each shown node is in */
	readonly islands: Map<string, number>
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
	/** The `key` of the Mod key's own events */
	private readonly modKeyName: string

	readonly selectedId = new WritableStore<string>(null)
	/**
	 * After a key press the keyboard selection owns the highlight until the mouse actually moves,
	 * so nodes sliding under a still pointer while the view pans don't steal it
	 */
	readonly keyboardActive = new WritableStore(false)
	/** A pinned node keeps it and its neighbors highlighted while you explore them */
	readonly pinnedId = new WritableStore<string>(null)
	readonly aim = new WritableStore<GraphAim>(null)
	/** A preview opened with Space, which follows the highlight as you move */
	readonly previewOpen = new WritableStore(false)

	constructor(context: GraphKeyboardContext, modKeyName = isMac ? 'Meta' : 'Control') {
		this.context = context
		this.modKeyName = modKeyName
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
	keydown(key: string, modifiers: GraphKeyModifiers = {}): boolean {
		const { shown, layout } = this.context
		if (!shown || !layout) return false

		if (key === 'Escape') return this.escape()

		const start = this.startingNode()
		const aimMode = this.aimModeFor(key)
		if (aimMode) {
			// Holding the key isn't a use of it
			this.startAim(aimMode, start)
			return false
		}
		if (arrowDirections[key]) {
			this.move(start, key, modifiers)
			return true
		}
		// Shift and Mod only go with the arrows; with anything else, e.g. one of the app's shortcuts,
		// they stop aiming
		if (modifiers.shift || modifiers.mod) {
			this.cancelAim()
			return false
		}
		return this.act(key, start)
	}

	/** Which way of aiming a modifier key starts, or null for any other key */
	private aimModeFor(key: string): GraphAim['mode'] {
		if (key === 'Shift') return 'neighbor'
		return key === this.modKeyName ? 'island' : null
	}

	/** Previews or opens the node you're at, returning whether the key does either */
	private act(key: string, start: string) {
		if (key === ' ') {
			this.togglePreview(start)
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

	/** Opens a preview of the node you're at, or closes the open one */
	private togglePreview(start: string) {
		if (this.previewOpen.value) {
			this.previewOpen.set(false)
		}
		else if (start) {
			this.keyboardActive.set(true)
			this.selectNode(start)
			this.previewOpen.set(true)
		}
	}

	/** Starts aiming from the node you're at, or at islands from the one you're in */
	private startAim(mode: GraphAim['mode'], start: string) {
		// Mod takes over from aiming with Shift, but not the other way round
		const aiming = mode === 'island' ? this.aimIn('island') : this.aim.value
		if (aiming || !start) return
		this.keyboardActive.set(true)
		this.selectNode(start)
		this.aim.set({ mode, origin: start, target: start })
	}

	/** Moves the selection with an arrow key, or the aim while a modifier is held */
	private move(start: string, key: string, modifiers: GraphKeyModifiers) {
		this.keyboardActive.set(true)
		if (!start) {
			this.selectNode(this.context.nodeNearestCenter())
		}
		else if (modifiers.mod) {
			if (!this.aimIn('island')) this.selectNode(start)
			this.aimAtIsland(start, key)
		}
		else if (modifiers.shift) {
			// The highlight stays on the node you aim from
			if (!this.aimIn('neighbor')) this.selectNode(start)
			this.aimAtNeighbor(this.navigableEdges, start, key)
		}
		else {
			this.selectNode(neighborInDirection(this.navigableEdges, this.context.layout, start, arrowDirections[key]) ?? start)
		}
	}

	keyup(key: string) {
		// Letting go of Shift moves to the node aimed at
		const neighborAim = this.aimIn('neighbor')
		if (key === 'Shift' && neighborAim) {
			this.aim.set(null)
			this.selectNode(neighborAim.target)
		}
		// Letting go of Mod moves into the island aimed at, leaving the pinned node's neighbors behind
		const islandAim = this.aimIn('island')
		if (key === this.modKeyName && islandAim) {
			this.aim.set(null)
			const pinned = this.pinnedNodes
			if (pinned && !pinned.has(islandAim.target)) this.unpin()
			this.keyboardActive.set(true)
			this.selectNode(islandAim.target)
		}
	}

	/** Lets go of an aim without moving, e.g. when the view loses focus while a key is held */
	cancelAim() {
		this.aim.set(null)
	}

	/**
	 * Undoes one thing per press, in this order: an aim, the preview, the pin, the selection. Once
	 * nothing is left the key isn't used, so the graph is left.
	 */
	escape(): boolean {
		if (this.aim.value) {
			this.cancelAim()
			return true
		}
		if (this.previewOpen.value) {
			this.previewOpen.set(false)
			return true
		}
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

	/** Selects a node, e.g. a search match, and gives it the highlight. The caller brings it into view. */
	select(id: string) {
		this.keyboardActive.set(true)
		this.selectedId.set(id)
	}

	clearSelection() {
		this.selectedId.set(null)
		this.keyboardActive.set(false)
	}

	/**
	 * Shift+arrow moves the aim from wherever it is to the nearest node in that direction, among the
	 * node you started from and its neighbors
	 */
	private aimAtNeighbor(edges: GraphEdge[], start: string, key: string) {
		const aim = this.aimIn('neighbor')
		const origin = aim?.origin ?? start
		const candidates = [origin, ...neighborsOf(edges, origin)]
		const target = nearestInDirection(candidates, this.context.layout, aim?.target ?? origin, arrowDirections[key])
		if (!target) return
		this.aim.set({ mode: 'neighbor', origin, target })
		this.context.keepInView(target)
	}

	/**
	 * Mod+arrow moves the aim to the nearest node in that direction that isn't in the island aimed at,
	 * so each press lassoes the next island over, ringing the node you'd land on
	 */
	private aimAtIsland(start: string, key: string) {
		const aim = this.aimIn('island')
		const from = aim?.target ?? start
		const { shown, islands, layout } = this.context
		const island = islands.get(from)
		const others = shown.nodes.map(n => n.id).filter(id => islands.get(id) !== island)
		const target = nearestInDirection(others, layout, from, arrowDirections[key])
		if (!target) return
		this.aim.set({ mode: 'island', origin: aim?.origin ?? start, target })
		this.context.keepInView(target)
	}

	/** The aim, if it's of the given mode */
	private aimIn(mode: GraphAim['mode']) {
		const aim = this.aim.value
		return aim?.mode === mode ? aim : null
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
