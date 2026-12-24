<script lang="ts">
import type { Circle } from 'common/graph/islandOutline'
import { besideNode, type NodeBox } from 'common/graph/viewport'
import type { TreeNode } from 'common/trees'
import NodePreview from 'app/views/summaries/NodePreview.svelte'

let {
	id,
	item,
	circle,
	viewWidth,
} : {
	id: string
	item: TreeNode
	/** Where the note's node is in the view */
	circle: Circle
	viewWidth: number
} = $props()

// Lifted so the note's title sits beside the node
const box: NodeBox = { width: 360, gap: 12, lift: 40 }

let position = $derived(besideNode(circle, box, viewWidth))

</script>

<div class="GraphPreview margins-tight"
	style:transform={`translate(${position.x}px, ${position.y}px)`}
	style:width={box.width + 'px'}
>
	{#key id}
		<NodePreview {item} layout="auto" />
	{/key}
</div>

<style lang="scss">
// A read-only preview of a note, set like the file tree's
.GraphPreview {
	position: absolute;
	top: 0;
	left: 0;
	z-index: 1000;
	max-height: 20em;
	overflow: hidden;
	pointer-events: none;
	--fontSize: calc(var(--noteFontSize) * .8);
	--headerFontSizeFactor: 2.25;

	border: 1px solid var(--borderColor);
	border-radius: var(--borderRadius);
	background-color: var(--transparentBackgroundColor);
	backdrop-filter: blur(20px);
}
</style>
