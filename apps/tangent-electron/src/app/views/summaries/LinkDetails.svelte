<script lang="ts">
import { fly, type FlyParams } from 'svelte/transition'

import type { ConnectionInfo } from 'common/indexing/indexTypes'
import LinkInfoView from './LinkInfoView.svelte'

let {
	links,
	x,
	y,
	flyParams,
	style = '',
} : {
	links: ConnectionInfo[]
	x: number
	y: number
	flyParams: FlyParams
	/** For what differs between views, such as the edge of the box */
	style?: string
} = $props()

</script>

<!-- One element, as the blur doesn't show inside a parent that is fading -->
<div class="LinkDetails"
	transition:fly={flyParams}
	{style}
	style:transform={`translate(${x}px, ${y}px)`}
	style:--backgroundColor="none"
>
	{#each links as link, index}
		{#if index}<hr/>{/if}
		<LinkInfoView {link} target="to" showHeader={false} className="connection" onSelect={() => {}} />
	{/each}
</div>

<style lang="scss">
.LinkDetails {
	position: absolute;
	top: 0;
	left: 0;
	z-index: 1000;
	max-width: 24em;

	border-radius: var(--borderRadius);
	background-color: var(--transparentBackgroundColor);
	backdrop-filter: blur(20px);
}

hr {
	margin: 0 .75em;
	border: none;
	height: 1px;
	background-color: var(--deemphasizedTextColor);
	opacity: .5;
}
</style>
