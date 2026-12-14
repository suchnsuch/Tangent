<script lang="ts">
import type { GraphEdge } from 'common/graph/graphTypes'
import type { Point } from 'common/geometry'

let {
	edge,
	from,
	to,
	arrow = null,
	added = false,
	highlighted = false,
	onpointerenter = null,
	onpointerleave = null,
} : {
	edge: GraphEdge
	/** Screen positions of the two ends */
	from: Point
	to: Point
	/** The id of the marker that draws an arrowhead at `to`, if any */
	arrow?: string
	added?: boolean
	highlighted?: boolean
	/** When set, the edge responds to the pointer through a wider invisible hit area */
	onpointerenter?: (event: PointerEvent) => void
	onpointerleave?: (event: PointerEvent) => void
} = $props()

</script>

<line
	class={edge.kind}
	class:added
	class:highlighted
	pathLength={added ? 1 : undefined}
	marker-end={arrow ? `url(#${arrow})` : undefined}
	x1={from.x} y1={from.y} x2={to.x} y2={to.y}
/>

{#if onpointerenter}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<line
		class="hitArea"
		x1={from.x} y1={from.y} x2={to.x} y2={to.y}
		{onpointerenter}
		{onpointerleave}
	/>
{/if}

<style lang="scss">
// The graph view dims links by lowering `--strength` on the layer they're drawn in, which fades their
// color: an opacity on each of hundreds of links made zooming slow while they were dimmed
line {
	stroke: color-mix(in srgb, var(--borderColor) var(--strength, 100%), transparent);
	stroke-width: var(--linkThickness, 1px);

	&.embed {
		stroke-dasharray: 4 2;
	}
	&.tag {
		stroke: color-mix(in srgb, var(--accentDeemphasizedBackgroundColor) var(--strength, 100%), transparent);
	}
	&.highlighted {
		stroke: var(--accentBackgroundColor);
		stroke-width: calc(var(--linkThickness, 1px) + .5px);
	}
	&.added {
		// Dash units are fractions of the line while `pathLength` is 1
		stroke: var(--accentBackgroundColor);
		stroke-dasharray: 1;
		animation: drawIn 1s ease-out both;
	}
}

line.hitArea {
	stroke: transparent;
	stroke-width: max(8px, var(--linkThickness, 1px));
	pointer-events: stroke;
	// Hovering shows the link's context; clicking does nothing, so not a pointing hand
	cursor: help;
	opacity: 1;
	animation: none;
}

@keyframes drawIn {
	from { stroke-dashoffset: 1; }
	to { stroke-dashoffset: 0; }
}
</style>
