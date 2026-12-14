<script lang="ts">
import type { GraphNodeKind } from 'common/graph/graphTypes'
import type { Point } from 'common/geometry'

let {
	kind,
	name = '',
	position,
	radius,
	hovered = false,
	labeled = false,
	added = false,
	removed = false,
	onclick = null,
	onpointerenter = null,
	onpointerleave = null,
} : {
	kind: GraphNodeKind
	name?: string
	/** Screen position of the node's center */
	position: Point
	radius: number
	hovered?: boolean
	/** Shows the label at the current zoom, even when not hovered */
	labeled?: boolean
	added?: boolean
	/** A ghost of a node removed by the last update, which fades out */
	removed?: boolean
	onclick?: (event: MouseEvent) => void
	onpointerenter?: (event: PointerEvent) => void
	onpointerleave?: (event: PointerEvent) => void
} = $props()

</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class={'GraphNodeView ' + kind}
	class:hovered
	class:added
	class:removed
	style:transform={`translate(${position.x}px, ${position.y}px)`}
	style:--radius={radius + 'px'}
	{onclick}
	{onpointerenter}
	{onpointerleave}
>
	<span class="dot"></span>
	<!-- Labels that can't show aren't rendered at all, as hundreds of hidden ones slow down zooming -->
	{#if name && (labeled || hovered || added)}
		<span class="label">{name}</span>
	{/if}
</div>

<style lang="scss">
.GraphNodeView {
	position: absolute;
	top: 0;
	left: 0;
	cursor: pointer;

	.dot {
		position: absolute;
		left: calc(var(--radius) * -1);
		top: calc(var(--radius) * -1);
		width: calc(var(--radius) * 2);
		height: calc(var(--radius) * 2);
		border-radius: 50%;
		box-sizing: border-box;
		background: var(--deemphasizedTextColor);
	}

	&.tag .dot {
		background: var(--accentDeemphasizedBackgroundColor);
	}

	&.unresolved .dot {
		background: none;
		border: 1px solid var(--deemphasizedTextColor);
	}

	&.hovered .dot {
		background: var(--accentActiveBackgroundColor);
	}

	.label {
		position: absolute;
		top: calc(var(--radius) + 2px);
		transform: translateX(-50%);
		white-space: nowrap;
		font-size: 12px;
		color: var(--textColor);
		pointer-events: none;
		opacity: var(--labelOpacity, 0);
		transition: opacity .2s;
	}

	&.hovered, &.added {
		.label {
			opacity: 1;
		}
	}

	&.added .dot {
		background: var(--accentBackgroundColor);
		animation: pulse 1s ease-out 3;
	}

	&.removed {
		pointer-events: none;
		animation: fadeOut 2.5s ease-in forwards;

		.dot {
			background: none;
			border: 1px dashed var(--deemphasizedTextColor);
		}
	}
}

@keyframes pulse {
	0% { box-shadow: 0 0 0 0 var(--accentBackgroundColor); }
	100% { box-shadow: 0 0 0 calc(var(--radius) * 2.5) transparent; }
}

@keyframes fadeOut {
	from { opacity: 1; }
	to { opacity: 0; }
}
</style>
