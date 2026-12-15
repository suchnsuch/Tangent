<script lang="ts">
import { getContext, onMount, untrack } from 'svelte'

import type { Workspace } from 'app/model'
import { CommandAction as command } from 'app/model/commands'
import { createCommandHandler } from 'app/model/commands/Command'
import type { GraphCommandContext } from 'app/model/commands/GraphCommand'
import GraphKeyboard from 'app/model/GraphKeyboard'
import type GraphViewState from 'app/model/GraphViewState'
import { appendContextTemplate } from 'app/model/menus'
import { startDrag } from 'app/utils/dragging'
import { isModKey } from 'app/utils/events'
import ZoomGesture from 'app/utils/ZoomGesture'
import type { Point } from 'common/geometry'
import { GraphDiff } from 'common/graph/diffGraph'
import { assignGroupColors, filterGraph, type GraphFilter, notesInScope, searchGraph } from 'common/graph/filterGraph'
import { edgeKey, type GraphEdge, type GraphNode } from 'common/graph/graphTypes'
import type { Circle } from 'common/graph/islandOutline'
import { findIslands, neighborsOf } from 'common/graph/navigateGraph'
import { centerPoints, fitPoints, keepInView, nearestNode, zoomAround } from 'common/graph/viewport'
import type { ConnectionInfo } from 'common/indexing/indexTypes'
import { getLinkContexts } from 'common/indexing/structureUtils'
import type { TreeNode } from 'common/trees'
import LinkDetails from 'app/views/summaries/LinkDetails.svelte'
import GraphEdgeView from './GraphEdgeView.svelte'
import GraphLassos from './GraphLassos.svelte'
import GraphNodeView from './GraphNodeView.svelte'
import GraphPreview from './GraphPreview.svelte'

const workspace = getContext('workspace') as Workspace

const {
	showGraphArrows,
	sizeGraphNodesByLinks,
	graphLabelZoom,
	graphLinkThickness,
	previewGraphNodesOnHover,
	graphPreviewDelay
} = workspace.settings

let {
	graphState,
	pane = false,
	scrollThrough = false,
	open,
} : {
	/** What this graph shows. It's read once, so key the view by it if it can change. */
	graphState: GraphViewState
	/**
	 * Whether the graph is a pane among others rather than full-screen. A pane doesn't take focus when
	 * it opens, and zooming stays within it.
	 */
	pane?: boolean
	/** Leaves scrolling without a modifier key to whatever contains the graph */
	scrollThrough?: boolean
	/** Opens a note or tag. The event tells how, as with links. */
	open: (target: TreeNode, event: MouseEvent | KeyboardEvent) => void
} = $props()

// Marker ids are shared by the whole document, and several graphs can be shown at once
const arrowId = $props.id()

// The graph's own commands only get their shortcuts here, as the workspace handles ungrouped ones
const commandHandler = createCommandHandler([
	workspace.commands.updateGraph,
	workspace.commands.fitGraph,
	workspace.commands.reorganizeGraph,
	workspace.commands.searchGraph
], {
	buildContext: (context: GraphCommandContext) => { context.graph = graphState }
})

// svelte-ignore state_referenced_locally
const { layoutState, options, scopeIds, groups, searchPosition, filtersOpen } = graphState
const { graph, layout, stale, recentChange, reorganizing } = layoutState
const {
	zoom,
	pan,
	showTags,
	showUnresolved,
	orphans,
	search,
	scope,
	groups: groupDefinitions,
	notes
} = options

const nodeRadius = 3
const nodeRadiusPerNeighbor = 1.5
// Used for every node when nodes aren't sized by their links
const uniformNodeRadius = 4
// Nodes grow more slowly than the distances between them as you zoom, and only within these bounds
const minNodeScale = .5
const maxNodeScale = 1.5
// The space kept around the graph when it's fitted to the view
const fitMargin = 60

// How far the pointer may move, in pixels, before a press on a node pans instead of opening it
const dragThreshold = 4
// How long the pointer rests on a link before its context is shown
const linkDetailsDelay = 500
// How far below the pointer a link's context is shown
const linkDetailsOffset = 20

// Going to a search match zooms in no further than this, so a note with few neighbors isn't shown huge
const matchZoomLimit = 3
// Wait for typing in the search field to pause before going to the first match
const searchDelay = 250
// How close to the edge of the view a keyboard selection may get before the view pans to it
const selectionMargin = 80

let view: HTMLElement = null
let hoveredId: string = $state(null)
// The key press being handled
let keyEvent: KeyboardEvent = null
const keyboard = new GraphKeyboard({
	get shown() { return filtered },
	get layout() { return $layout },
	get islands() { return islands },
	get hoveredId() { return hoveredId },
	nodeNearestCenter,
	keepInView: keepNodeInView,
	open: id => openNode(id, keyEvent)
})
const { selectedId, keyboardActive, pinnedId, aim, previewOpen } = keyboard
// As `keyboard.focusId` and `keyboard.shownPinId`, read through the stores so the view follows them
let focusId = $derived($keyboardActive ? $selectedId : hoveredId ?? $selectedId)
let linkDetails: Point & { links: ConnectionInfo[] } = $state(null)
// Resting the pointer on a node previews it; Space opens a preview that follows wherever you are
let hoverPreviewId: string = $state(null)
let viewWidth = $state(0)
let linkDetailsTimeout: ReturnType<typeof setTimeout> = null

let filter: GraphFilter = $derived({
	showTags: $showTags,
	showUnresolved: $showUnresolved,
	orphans: $orphans,
	// A scope whose query can't be run limits nothing, with its error in the controls
	scope: notesInScope($notes, $scope.trim() && $scopeIds ? $scopeIds : null) ?? undefined
})
let filtered = $derived($graph ? filterGraph($graph, filter) : null)
// Searching finds nodes rather than hiding the rest: matches stay bright while everything else dims
let searchMatches = $derived(filtered ? searchGraph(filtered.nodes, $search) : [])
let searchMatchSet = $derived(new Set(searchMatches))
let groupColors = $derived(filtered ? assignGroupColors(filtered.nodes, $groups) : new Map<string, string>())
// Notes placed again as they got their first link are highlighted as if they were new
let addedNodes = $derived(new Set([...$recentChange?.diff.addedNodes.map(n => n.id) ?? [], ...$recentChange?.placedAgain ?? []]))
let addedEdges = $derived(new Set($recentChange?.diff.addedEdges.map(edgeKey)))

let shownPinId = $derived($pinnedId && filtered?.nodes.some(n => n.id === $pinnedId) ? $pinnedId : null)
// The pinned node and the focused one are both highlighted, so hovering another node while one is
// pinned shows how the two connect
let highlightIds = $derived([...new Set([shownPinId, focusId].filter(id => id))])

// The highlighted nodes' edges, and the nodes that stay emphasized while everything else dims
let highlightEdges = $derived(highlightIds.length && filtered
	? filtered.edges.filter(e => highlightIds.includes(e.from) || highlightIds.includes(e.to))
	: [])
let highlightNodes = $derived(highlightIds.length
	? new Set([...highlightIds, ...highlightEdges.map(e => e.from), ...highlightEdges.map(e => e.to)])
	: null)
// Past the label zoom every node shows its name; before it, only highlighted ones do
let showLabels = $derived($zoom >= $graphLabelZoom)
let nodeScale = $derived(Math.min(maxNodeScale, Math.max(minNodeScale, Math.sqrt($zoom))))

// Which island of linked nodes each shown node is in, for jumping between islands
let islands = $derived(filtered ? findIslands(filtered.nodes.map(n => n.id), filtered.edges) : new Map<string, number>())

// The zoom that node positions were last computed for, so pan can follow zoom changes
let appliedZoom = zoom.value
// The screen point to keep fixed through the next zoom change; the view center when null
let zoomAnchor: Point = null

const zoomGesture = new ZoomGesture()
let dragDistance = 0

onMount(() => {
	if (!pane) view?.focus()

	const stopShowing = layoutState.show()
	return () => {
		stopShowing()
		clearLinkDetails()
	}
})

$effect(() => {
	const newZoom = $zoom
	if (newZoom === appliedZoom || !$pan) return
	pan.set(zoomAround($pan, zoomAnchor ?? viewCenter(), appliedZoom, newZoom))
	appliedZoom = newZoom
	zoomAnchor = null
})

// Keep the scope and group queries resolved while the graph is shown
$effect(() => {
	// By the time this stops, the prop may already be the next graph's
	const shown = graphState
	shown.resolveQueries($scope, $groupDefinitions)
	return () => shown.stopQueries()
})

// Closing a pane's Graph Filters goes back to the graph, as the settings they opened from go away
// too. If they closed because something else was clicked, focus stays there.
$effect(() => {
	if (!pane || !$filtersOpen) return
	return () => {
		const focused = document.activeElement
		if (focused === document.body || focused?.closest('.GraphControls')) view?.focus()
	}
})

// Search as you type: once typing pauses, go to the first match. Emptying the search lets go of
// the match you were at, so the whole graph comes back.
let searchWasActive = false
$effect(() => {
	const text = $search.trim()
	if (!text) {
		if (searchWasActive) keyboard.clearSelection()
		searchWasActive = false
		return
	}
	searchWasActive = true
	const timeout = setTimeout(() => untrack(() => {
		// Only once the matches for this text are known, and when they don't already include the selection
		if (searchMatches.length && !searchMatchSet.has($selectedId)) goToMatch(1)
	}), searchDelay)
	return () => clearTimeout(timeout)
})

// A node's preview shows once the pointer has rested on it for a moment, unless turned off
$effect(() => {
	const id = hoveredId
	hoverPreviewId = null
	if (!id || !$previewGraphNodesOnHover) return
	const timeout = setTimeout(() => hoverPreviewId = id, $graphPreviewDelay * 1000)
	return () => clearTimeout(timeout)
})

// The preview shown, if any, and where its node is in the view
let preview = $derived.by(() => {
	const id = $previewOpen ? focusId : hoverPreviewId
	const node = id && layoutState.getTreeNode(id)
	const circle = id && circleOf(id)
	if (!node || !circle || !$pan) return null
	return { id, node, circle: { ...circle, x: circle.x + $pan.x, y: circle.y + $pan.y } }
})

// Enter and Shift+Enter in the search field step through the matches
$effect(() => graphState.onSearchStep(goToMatch))

// Tell the search field which match you're at, e.g. "2 of 7"
$effect(() => {
	searchPosition.set({ index: searchMatches.indexOf($selectedId), count: searchMatches.length })
})

// Fit the graph to the view whenever there's no pan: on first use, and after Fit Graph to Window
$effect(() => {
	if ($pan === null && filtered && $layout?.size && view) fitToView()
})

function viewCenter(): Point {
	const rect = view.getBoundingClientRect()
	return { x: rect.width / 2, y: rect.height / 2 }
}

/** Fits the shown nodes into the view, leaving out any hidden by the filters or removed since the last update */
function fitToView() {
	fitView(filtered.nodes.map(n => $layout.get(n.id)).filter(p => p))
}

/** Zooms and pans so that some points fill the view, zooming in no further than `maxZoom` */
function fitView(points: Point[], maxZoom = Infinity) {
	// No points have no bounds, e.g. a search match added since the layout was last updated
	if (!view || !points.length) return
	const rect = view.getBoundingClientRect()
	zoom.set(fitPoints(points, rect, fitMargin, maxZoom).zoom)
	// The zoom setting keeps to its range, so center at the zoom it took
	appliedZoom = zoom.value
	pan.set(centerPoints(points, rect, appliedZoom))
}

/**
 * Selects the next or previous search match, and zooms in or out so it and its neighbors fit in
 * view. From no match, the first step goes to the first or last one.
 */
function goToMatch(direction: 1 | -1) {
	if (!searchMatches.length || !view) return
	const index = searchMatches.indexOf($selectedId)
	const next = index < 0
		? searchMatches[direction === 1 ? 0 : searchMatches.length - 1]
		: searchMatches[(index + direction + searchMatches.length) % searchMatches.length]
	keyboard.select(next)
	const around = [next, ...neighborsOf(filtered.edges, next)].map(id => $layout.get(id)).filter(p => p)
	fitView(around, matchZoomLimit)
}

/** Whether a node fades back: while something is highlighted or searched for, all the rest do */
function isDimmed(id: string) {
	if (!highlightNodes && !searchMatches.length) return false
	return !highlightNodes?.has(id) && !searchMatchSet.has(id)
}

/** Whether a node is pinned, and whether it's where you are or you've moved on to another node */
function pinStateOf(id: string) {
	if (shownPinId !== id) return null
	return !focusId || focusId === id ? 'here' : 'away'
}

function radiusOf(id: string) {
	const base = $sizeGraphNodesByLinks
		? nodeRadius + Math.sqrt(filtered?.degree.get(id) ?? 0) * nodeRadiusPerNeighbor
		: uniformNodeRadius
	return base * nodeScale
}

/**
 * Where an edge ends: at the target's center, or at its rim when an arrow is drawn there
 */
function edgeEnd(edge: { from: string, to: string }, from: Point, to: Point): Point {
	if (!$showGraphArrows) return to
	const dx = to.x - from.x
	const dy = to.y - from.y
	const length = Math.sqrt(dx * dx + dy * dy)
	const inset = radiusOf(edge.to) + 1
	if (length <= inset) return to
	return { x: to.x - dx / length * inset, y: to.y - dy / length * inset }
}

function screenPosition(id: string): Point {
	const p = $layout?.get(id)
	if (!p) return null
	return { x: p.x * $zoom, y: p.y * $zoom }
}

/** Where a node is drawn, before panning, or null when it isn't */
function circleOf(id: string): Circle {
	const p = screenPosition(id)
	return p && { ...p, r: radiusOf(id) }
}

function onWheel(event: WheelEvent) {
	if (event.defaultPrevented) return
	if (event.ctrlKey || event.metaKey) zoomWithWheel(event)
	else if (!scrollThrough) panWithWheel(event)
}

function zoomWithWheel(event: WheelEvent) {
	const action = zoomGesture.next(canLeaveByZooming(event))
	// A pane keeps every zoom to itself, as the Tangent would change focus level with it
	if (pane) event.preventDefault()
	if (action === 'leave') {
		// Let the Tangent move up to the Map, focused on whatever is under the pointer
		const node = hoveredId && layoutState.getTreeNode(hoveredId)
		if (node) (event as any).treeNode = node
	}
	if (action !== 'zoom') return

	const rect = view.getBoundingClientRect()
	zoomAnchor = { x: event.clientX - rect.left, y: event.clientY - rect.top }
	zoom.applyWheelEvent(event)
	event.preventDefault()
}

/** There's no focus level below the graph, so only zooming in can leave it */
function canLeaveByZooming(event: WheelEvent) {
	return !pane && event.deltaY < 0 && zoom.value >= zoom.range.max
}

function panWithWheel(event: WheelEvent) {
	// There's nothing to pan until the graph has first been fitted to the view
	if (!pan.value) return
	pan.set({ x: pan.value.x - event.deltaX, y: pan.value.y - event.deltaY })
	event.preventDefault()
}

function onPointerDown(event: PointerEvent) {
	if (event.defaultPrevented || event.button !== 0) return
	view?.focus()

	let last = { x: event.clientX, y: event.clientY }
	dragDistance = 0
	startDrag({
		move(moveEvent: PointerEvent) {
			const dx = moveEvent.clientX - last.x
			const dy = moveEvent.clientY - last.y
			dragDistance += Math.abs(dx) + Math.abs(dy)
			if (pan.value) pan.set({ x: pan.value.x + dx, y: pan.value.y + dy })
			last = { x: moveEvent.clientX, y: moveEvent.clientY }
		}
	})
}

function onEdgePointerEnter(event: PointerEvent, edge: GraphEdge) {
	clearLinkDetails()
	const rect = view.getBoundingClientRect()
	const point = { x: event.clientX - rect.left, y: event.clientY - rect.top }
	linkDetailsTimeout = setTimeout(() => {
		const links = getLinkContexts(workspace.directoryStore,
			layoutState.getTreeNode(edge.from),
			layoutState.getTreeNode(edge.to))
		if (links.length) linkDetails = { ...point, links }
	}, linkDetailsDelay)
}

function clearLinkDetails() {
	if (linkDetailsTimeout) clearTimeout(linkDetailsTimeout)
	linkDetailsTimeout = null
	linkDetails = null
}

function onNodePointerEnter(id: string) {
	hoveredId = id
	// A link's context is only for hovering the link itself, away from any note
	clearLinkDetails()
}

function onNodeClick(event: MouseEvent, node: GraphNode) {
	// A drag that started on a node pans rather than opens
	if (dragDistance > dragThreshold) return
	openNode(node.id, event)
	event.preventDefault()
}

function onNodeContextMenu(event: MouseEvent, node: GraphNode) {
	appendContextTemplate(event, [
		{
			label: shownPinId === node.id ? 'Unpin Highlight' : 'Pin Highlight',
			click: () => keyboard.togglePin(node.id)
		}
	])
}

function onViewClick(event: MouseEvent) {
	// A click on the background, not a node or the end of a drag, clears the pin
	if (event.defaultPrevented || dragDistance > dragThreshold || !shownPinId) return
	keyboard.unpin()
}

function onViewContextMenu(event: MouseEvent) {
	// Nodes add their own items first, as their right-clicks reach the view too
	appendContextTemplate(event, [
		{ command: workspace.commands.fitGraph, commandContext: { graph: graphState } },
		{
			label: 'Open Graph View Documentation',
			click: () => workspace.api.documentation.open('Graph View')
		}
	], 'bottom')
}

function openNode(id: string, event: MouseEvent | KeyboardEvent) {
	const target = layoutState.getTreeNode(id)
	if (target) open(target, event)
}

function onKeydown(event: KeyboardEvent) {
	// Keys typed into the controls panel are for its inputs
	if (event.defaultPrevented || event.target !== view) return
	// A shortcut such as Mod+F isn't the start of a jump between islands
	if (commandHandler(event)) {
		keyboard.cancelAim()
		return
	}
	if (pane && openWithModifiers(event)) return
	if (hasUnusedModifier(event)) return
	keyEvent = event
	if (keyboard.keydown(event.key, { shift: event.shiftKey, mod: isModKey(event) })) event.preventDefault()
}

/** Whether a key is held that graph navigation doesn't use, e.g. Ctrl on macOS */
function hasUnusedModifier(event: KeyboardEvent) {
	return event.altKey || ((event.ctrlKey || event.metaKey) && !isModKey(event))
}

/** Enter with Shift or Alt opens a note like a click with the same key held */
function openWithModifiers(event: KeyboardEvent) {
	const held = event.shiftKey || event.altKey
	if (event.key !== 'Enter' || !held) return false

	// Holding Shift may be aiming at another node by now
	const id = $aim?.target ?? focusId
	keyboard.cancelAim()
	if (id) openNode(id, event)
	event.preventDefault()
	return true
}

function onPointerMove(event: PointerEvent) {
	// Only real mouse movement hands the highlight back to hovering
	if (event.movementX || event.movementY) keyboard.pointerMoved()
}

/** The shown node nearest the center of the view */
function nodeNearestCenter(): string {
	const shown = new Set(filtered.nodes.map(n => n.id))
	return nearestNode(viewCenter(), [...$layout].filter(([id]) => shown.has(id)), { zoom: $zoom, pan: $pan })
}

/** Pans just enough to keep a node on screen */
function keepNodeInView(id: string) {
	const p = screenPosition(id)
	if (!p) return
	const rect = view.getBoundingClientRect()
	pan.set(keepInView(p, $pan, rect, selectionMargin))
}

</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<main
	bind:this={view}
	bind:clientWidth={viewWidth}
	class="GraphView"
	class:showLabels
	class:reorganizing={$reorganizing}
	style:--linkThickness={$graphLinkThickness + 'px'}
	tabindex="0"
	onwheel={onWheel}
	onpointerdown={onPointerDown}
	onclick={onViewClick}
	oncontextmenu={onViewContextMenu}
	onpointermove={onPointerMove}
	onkeydown={onKeydown}
	onkeyup={e => keyboard.keyup(e.key)}
	onblur={() => keyboard.cancelAim()}
>
	{#if filtered && $pan}
		<div class="container" style:transform={`translate(${$pan.x}px, ${$pan.y}px)`}>
			<svg class="edges" class:dimmed={highlightNodes != null || searchMatches.length > 0}>
				<defs>
					<!-- Takes the color of the link it ends -->
					<marker id={arrowId} viewBox="0 0 10 10" refX="10" refY="5"
						markerWidth="6" markerHeight="6" orient="auto-start-reverse"
					>
						<path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
					</marker>
				</defs>
				{#each filtered.edges as edge (edgeKey(edge))}
					{@const from = screenPosition(edge.from)}
					{@const to = screenPosition(edge.to)}
					{#if from && to}
						<GraphEdgeView {edge} {from} to={edgeEnd(edge, from, to)}
							arrow={$showGraphArrows ? arrowId : null}
							added={addedEdges.has(edgeKey(edge))}
							onpointerenter={e => onEdgePointerEnter(e, edge)}
							onpointerleave={clearLinkDetails}
						/>
					{/if}
				{/each}
			</svg>

			{#if $aim?.mode === 'island'}
				<!-- A lasso around every island while aiming at them, so you can see where you can go -->
				<GraphLassos nodes={filtered.nodes} edges={filtered.edges}
					{islands}
					aimedIsland={islands.get($aim?.target)}
					{circleOf}
				/>
			{/if}

			<!-- Above the dimmed edges, but behind the nodes and their labels -->
			<svg class="edges highlight">
				{#each highlightEdges as edge (edgeKey(edge))}
					{@const from = screenPosition(edge.from)}
					{@const to = screenPosition(edge.to)}
					{#if from && to}
						<GraphEdgeView {edge} {from} to={edgeEnd(edge, from, to)} arrow={$showGraphArrows ? arrowId : null} highlighted />
					{/if}
				{/each}
			</svg>

			{#each filtered.nodes as node (node.id)}
				{@const position = screenPosition(node.id)}
				{#if position}
					<GraphNodeView
						kind={node.kind}
						name={node.name}
						{position}
						radius={radiusOf(node.id)}
						color={groupColors.get(node.id)}
						hovered={!$keyboardActive && hoveredId === node.id}
						selected={$selectedId === node.id && focusId === node.id}
						emphasized={highlightNodes?.has(node.id)}
						labeled={showLabels}
						dimmed={isDimmed(node.id)}
						pinned={pinStateOf(node.id)}
						aimedAt={$aim?.target === node.id}
						added={addedNodes.has(node.id)}
						onclick={e => onNodeClick(e, node)}
						oncontextmenu={e => onNodeContextMenu(e, node)}
						onpointerenter={() => onNodePointerEnter(node.id)}
						onpointerleave={() => { if (hoveredId === node.id) hoveredId = null }}
					/>
				{/if}
			{/each}

			{#each [...($recentChange?.removedPositions ?? [])] as [id, position] (id)}
				{#if position}
					<GraphNodeView kind="note" removed
						position={{ x: position.x * $zoom, y: position.y * $zoom }}
						radius={nodeRadius}
					/>
				{/if}
			{/each}
		</div>
	{/if}

	{#if preview}
		<GraphPreview id={preview.id} item={preview.node} circle={preview.circle} {viewWidth} />
	{/if}

	{#if linkDetails}
		<LinkDetails links={linkDetails.links}
			x={linkDetails.x}
			y={linkDetails.y + linkDetailsOffset}
			flyParams={{ duration: 300, y: 10 }}
			style="border: 1px solid var(--borderColor); pointer-events: none"
		/>
	{/if}

	{#if $stale}
		<div class="staleNotice" onpointerdown={e => e.stopPropagation()} role="status">
			<span>Changed since the layout was saved: {GraphDiff.describe($stale)}</span>
			<button use:command={{ command: workspace.commands.updateGraph }}>Update</button>
		</div>
	{/if}
</main>

<style lang="scss">
.GraphView {
	position: absolute;
	inset: 0;
	overflow: hidden;
	cursor: grab;
	background: var(--noteBackgroundColor);

	&:focus {
		outline: none;
	}

	&.showLabels {
		--labelOpacity: .8;
	}

	// After reorganizing, nodes glide to their new places. Links can't animate between
	// positions, so they fade out until the nodes arrive.
	&.reorganizing {
		:global(.GraphNodeView) {
			transition: transform 1s ease-in-out;
		}
		.edges {
			opacity: 0;
		}
	}
}

.container {
	position: absolute;
	top: 0;
	left: 0;
	will-change: transform;
}

.edges {
	position: absolute;
	top: 0;
	left: 0;
	width: 1px;
	height: 1px;
	overflow: visible;
	pointer-events: none;
}

.edges {
	transition: opacity .3s;

	// Links dim by fading their color; see GraphEdgeView
	&.dimmed {
		--strength: 20%;
	}
}

.staleNotice {
	position: absolute;
	left: 50%;
	bottom: 1.5em;
	transform: translateX(-50%);

	display: flex;
	align-items: center;
	gap: 1em;
	padding: .5em .5em .5em 1em;

	background: var(--backgroundColor);
	border: 1px solid var(--borderColor);
	border-radius: var(--borderRadius);
	color: var(--deemphasizedTextColor);
	cursor: default;
}
</style>
