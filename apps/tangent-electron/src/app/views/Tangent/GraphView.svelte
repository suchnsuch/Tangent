<script lang="ts">
import { onMount } from 'svelte'

import type GraphViewState from 'app/model/GraphViewState'
import { startDrag } from 'app/utils/dragging'
import ZoomGesture from 'app/utils/ZoomGesture'
import type { Point } from 'common/geometry'
import { filterGraph, type GraphFilter } from 'common/graph/filterGraph'
import { edgeKey, type GraphNode } from 'common/graph/graphTypes'
import { centerPoints, fitPoints, zoomAround } from 'common/graph/viewport'
import type { TreeNode } from 'common/trees'
import GraphEdgeView from './GraphEdgeView.svelte'
import GraphNodeView from './GraphNodeView.svelte'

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

// svelte-ignore state_referenced_locally
const { layoutState, options } = graphState
const { graph, layout } = layoutState
const {
	zoom,
	pan,
	notes
} = options

const nodeRadius = 3
const nodeRadiusPerNeighbor = 1.5
// Past this zoom every node shows its name; before it, only the hovered one does
const labelZoom = 1.5
// Nodes grow more slowly than the distances between them as you zoom, and only within these bounds
const minNodeScale = .5
const maxNodeScale = 1.5
// The space kept around the graph when it's fitted to the view
const fitMargin = 60

// How far the pointer may move, in pixels, before a press on a node pans instead of opening it
const dragThreshold = 4

let view: HTMLElement = null
let hoveredId: string = $state(null)

let filter: GraphFilter = $derived({
	showTags: true,
	showUnresolved: true,
	orphans: 'show',
	scope: $notes
})
let filtered = $derived($graph ? filterGraph($graph, filter) : null)

let showLabels = $derived($zoom >= labelZoom)
let nodeScale = $derived(Math.min(maxNodeScale, Math.max(minNodeScale, Math.sqrt($zoom))))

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
	}
})

$effect(() => {
	const newZoom = $zoom
	if (newZoom === appliedZoom || !$pan) return
	pan.set(zoomAround($pan, zoomAnchor ?? viewCenter(), appliedZoom, newZoom))
	appliedZoom = newZoom
	zoomAnchor = null
})

// Fit the graph to the view whenever there's no pan, as on first use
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

/** Zooms and pans so that some points fill the view */
function fitView(points: Point[]) {
	if (!view || !points.length) return
	const rect = view.getBoundingClientRect()
	zoom.set(fitPoints(points, rect, fitMargin).zoom)
	// The zoom setting keeps to its range, so center at the zoom it took
	appliedZoom = zoom.value
	pan.set(centerPoints(points, rect, appliedZoom))
}

function radiusOf(id: string) {
	return (nodeRadius + Math.sqrt(filtered?.degree.get(id) ?? 0) * nodeRadiusPerNeighbor) * nodeScale
}

function screenPosition(id: string): Point {
	const p = $layout?.get(id)
	if (!p) return null
	return { x: p.x * $zoom, y: p.y * $zoom }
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

function onNodeClick(event: MouseEvent, node: GraphNode) {
	// A drag that started on a node pans rather than opens
	if (dragDistance > dragThreshold) return
	openNode(node.id, event)
	event.preventDefault()
}

function openNode(id: string, event: MouseEvent | KeyboardEvent) {
	const target = layoutState.getTreeNode(id)
	if (target) open(target, event)
}

</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<main
	bind:this={view}
	class="GraphView"
	class:showLabels
	tabindex="0"
	onwheel={onWheel}
	onpointerdown={onPointerDown}
>
	{#if filtered && $pan}
		<div class="container" style:transform={`translate(${$pan.x}px, ${$pan.y}px)`}>
			<svg class="edges">
				{#each filtered.edges as edge (edgeKey(edge))}
					{@const from = screenPosition(edge.from)}
					{@const to = screenPosition(edge.to)}
					{#if from && to}
						<GraphEdgeView {edge} {from} {to} />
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
						hovered={hoveredId === node.id}
						labeled={showLabels}
						onclick={e => onNodeClick(e, node)}
						onpointerenter={() => hoveredId = node.id}
						onpointerleave={() => { if (hoveredId === node.id) hoveredId = null }}
					/>
				{/if}
			{/each}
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
</style>
