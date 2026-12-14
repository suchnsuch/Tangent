<script lang="ts">
import type { GraphEdge } from 'common/graph/graphTypes'
import type { Point } from 'common/geometry'

let {
	edge,
	from,
	to,
} : {
	edge: GraphEdge
	/** Screen positions of the two ends */
	from: Point
	to: Point
} = $props()

</script>

<line
	class={edge.kind}
	x1={from.x} y1={from.y} x2={to.x} y2={to.y}
/>

<style lang="scss">
line {
	stroke: var(--borderColor);
	stroke-width: 1px;

	&.embed {
		stroke-dasharray: 4 2;
	}
	&.tag {
		stroke: var(--accentDeemphasizedBackgroundColor);
	}
}
</style>
