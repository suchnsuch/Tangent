<script lang="ts">
import type { GraphNodeKind } from 'common/graph/graphTypes'
import type { Point } from 'common/geometry'

let {
	kind,
	name = '',
	position,
	radius,
	color = null,
	hovered = false,
	selected = false,
	emphasized = false,
	labeled = false,
	pinned = null,
	aimedAt = false,
	dimmed = false,
	added = false,
	removed = false,
	onclick = null,
	oncontextmenu = null,
	onpointerenter = null,
	onpointerleave = null,
} : {
	kind: GraphNodeKind
	name?: string
	/** Screen position of the node's center */
	position: Point
	radius: number
	/** A group color, replacing the default node color */
	color?: string
	hovered?: boolean
	/** Selected with the keyboard */
	selected?: boolean
	/** Shows the label, e.g. for neighbors of the hovered node */
	emphasized?: boolean
	/** Shows the label at the current zoom, even when not emphasized */
	labeled?: boolean
	/**
	 * Pinned from the context menu, keeping it and its neighbors highlighted. 'here' while nothing else is
	 * hovered or selected, 'away' once another node is.
	 */
	pinned?: 'here' | 'away'
	/** Where the keyboard will move once the modifier key is let go */
	aimedAt?: boolean
	dimmed?: boolean
	added?: boolean
	/** A ghost of a node removed by the last update, which fades out */
	removed?: boolean
	onclick?: (event: MouseEvent) => void
	oncontextmenu?: (event: MouseEvent) => void
	onpointerenter?: (event: PointerEvent) => void
	onpointerleave?: (event: PointerEvent) => void
} = $props()

</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class={'GraphNodeView ' + kind}
	class:hovered
	class:selected
	class:emphasized
	class:pinned={pinned != null}
	class:pinnedHere={pinned === 'here'}
	class:aimedAt
	class:dimmed
	class:added
	class:removed
	style:transform={`translate(${position.x}px, ${position.y}px)`}
	style:--radius={radius + 'px'}
	style:--groupColor={color}
	{onclick}
	{oncontextmenu}
	{onpointerenter}
	{onpointerleave}
>
	<span class="dot"></span>
	<!-- Labels that can't show aren't rendered at all, as hundreds of hidden ones slow down zooming -->
	{#if name && (labeled || hovered || selected || emphasized || pinned || aimedAt || added)}
		<span class="label">{name}</span>
	{/if}
</div>

<style lang="scss">
.GraphNodeView {
	position: absolute;
	top: 0;
	left: 0;
	cursor: pointer;
	// How strongly the node is drawn. Dimming fades its colors rather than setting its opacity:
	// hundreds of nodes each with their own opacity made zooming slow while they were dimmed.
	--strength: 100%;

	.dot {
		position: absolute;
		left: calc(var(--radius) * -1);
		top: calc(var(--radius) * -1);
		width: calc(var(--radius) * 2);
		height: calc(var(--radius) * 2);
		border-radius: 50%;
		box-sizing: border-box;
		background: color-mix(in srgb, var(--groupColor, var(--deemphasizedTextColor)) var(--strength), transparent);
	}

	&.tag .dot {
		background: color-mix(in srgb, var(--groupColor, var(--accentDeemphasizedBackgroundColor)) var(--strength), transparent);
	}

	&.unresolved .dot {
		background: none;
		border: 1px solid color-mix(in srgb, var(--groupColor, var(--deemphasizedTextColor)) var(--strength), transparent);
	}

	&.hovered .dot, &.selected .dot, &.pinnedHere .dot {
		background: var(--accentActiveBackgroundColor);
	}

	&.pinned .dot {
		box-shadow: 0 0 0 2px var(--noteBackgroundColor), 0 0 0 4px var(--accentBackgroundColor);
	}

	// Only the ring changes, so the note still looks as it will once you move there
	&.aimedAt .dot {
		box-shadow: 0 0 0 2px var(--noteBackgroundColor), 0 0 0 4px var(--accentActiveBackgroundColor);
	}

	// Labels let the pointer through, so a label never covers another node
	.label {
		position: absolute;
		top: calc(var(--radius) + 2px);
		transform: translateX(-50%);
		white-space: nowrap;
		font-size: 12px;
		color: color-mix(in srgb, var(--textColor) var(--strength), transparent);
		opacity: var(--labelOpacity, 0);
		transition: opacity .2s;
		pointer-events: none;
	}

	&.hovered, &.selected, &.emphasized, &.added {
		.label {
			opacity: 1;
		}
	}

	// While its node is highlighted, the label is part of the node for the pointer: hovering or
	// clicking it counts as the node, and links passing under it don't show their context
	&.hovered, &.selected, &.emphasized {
		.label {
			pointer-events: auto;
		}
	}

	// Dims without a fade: fading hundreds of nodes at once made them vanish for a moment
	&.dimmed {
		--strength: 25%;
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
