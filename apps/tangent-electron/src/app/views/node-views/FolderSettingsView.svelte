<script lang="ts">
import { getContext } from 'svelte'
import type { Workspace } from 'app/model'
import type { FolderViewState } from 'app/model/nodeViewStates'
import WorkspaceFileHeader from 'app/utils/WorkspaceFileHeader.svelte'
import SetLensSelector from './common/SetLensSelector.svelte'

const workspace = getContext('workspace') as Workspace

export let state: FolderViewState

</script>
<div class="lens-settings-row">
	<!-- The workspace folder itself is never renamed -->
	<WorkspaceFileHeader node={state.node} showExtension={false} editable={state.node !== workspace.directoryStore.files} />
</div>
<div class="lens-settings-row">
	{#if !state.isLensOverridden}
		<SetLensSelector viewState={state}/>
	{/if}
	<slot></slot>
</div>
