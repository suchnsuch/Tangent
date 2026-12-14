<script lang="ts">
import type { GraphEdge } from 'common/graph/graphTypes'
import type { Point } from 'common/geometry'

let {
	edge,
	from,
	to,
	arrow = null,
} : {
	edge: GraphEdge
	/** Screen positions of the two ends */
	from: Point
	to: Point
	/** The id of the marker that draws an arrowhead at `to`, if any */
	arrow?: string
} = $props()

</script>

<line
	class={edge.kind}
	marker-end={arrow ? `url(#${arrow})` : undefined}
	x1={from.x} y1={from.y} x2={to.x} y2={to.y}
/>

<style lang="scss">
line {
	stroke: var(--borderColor);
	stroke-width: var(--linkThickness, 1px);

	&.embed {
		stroke-dasharray: 4 2;
	}
	&.tag {
		stroke: var(--accentDeemphasizedBackgroundColor);
	}
}
</style>
