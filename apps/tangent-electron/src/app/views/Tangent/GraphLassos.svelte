<script lang="ts">
import type { GraphEdge, GraphNode } from 'common/graph/graphTypes'
import { type Circle, islandLassos, type LassoLink, type LassoNode, type LassoSpacing } from 'common/graph/islandOutline'

let {
	nodes,
	edges,
	islands,
	aimedIsland,
	circleOf,
} : {
	nodes: GraphNode[]
	edges: GraphEdge[]
	/** Which island each node is in */
	islands: Map<string, number>
	aimedIsland: number
	/** Where a node is drawn, or null when it isn't */
	circleOf: (id: string) => Circle
} = $props()

// The space a lasso keeps around its island, and the gap it leaves around other islands' nodes
const spacing: LassoSpacing = { padding: 10, linkPadding: 6, gap: 6 }

let lassos = $derived.by(() => {
	const lassoNodes: LassoNode[] = []
	for (const node of nodes) {
		const circle = circleOf(node.id)
		if (circle) lassoNodes.push({ island: islands.get(node.id), ...circle })
	}
	const links: LassoLink[] = []
	for (const edge of edges) {
		const from = circleOf(edge.from)
		const to = circleOf(edge.to)
		if (from && to) links.push({ island: islands.get(edge.from), ends: [from, to] })
	}
	return islandLassos(lassoNodes, links, aimedIsland, spacing)
})

</script>

<svg>
	{#each lassos as lasso (lasso.island)}
		<path d={lasso.path} class:aimed={lasso.aimed} />
	{/each}
</svg>

<style lang="scss">
svg {
	position: absolute;
	top: 0;
	left: 0;
	width: 1px;
	height: 1px;
	overflow: visible;
	pointer-events: none;
}

// Every island is outlined faintly, so you can see where you can go, and the one aimed at stands out
path {
	fill: none;
	// A lasso's holes, around other islands' nodes, stay unshaded
	fill-rule: evenodd;
	stroke: var(--deemphasizedTextColor);
	stroke-opacity: .5;
	stroke-width: 1px;
	stroke-dasharray: 4 4;
	stroke-linejoin: round;

	&.aimed {
		fill: var(--accentBackgroundColor);
		fill-opacity: .08;
		stroke: var(--accentBackgroundColor);
		stroke-opacity: 1;
		stroke-width: 1.5px;
		stroke-dasharray: 6 4;
	}
}
</style>
