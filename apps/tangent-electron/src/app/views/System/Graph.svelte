<script lang="ts">
import { getContext } from 'svelte'
import type Workspace from 'app/model/Workspace'
import SettingView from './SettingView.svelte'

const workspace = getContext('workspace') as Workspace
const settings = workspace.settings

</script>

<main>
	<h2>Appearance</h2>
	<div class="settingsGroup">
		<SettingView setting={settings.sizeGraphNodesByLinks} />
		<SettingView setting={settings.showGraphArrows} />
	</div>
	<div class="settingsGroup">
		<SettingView setting={settings.graphLinkThickness} />
		<SettingView setting={settings.graphLabelZoom} />
	</div>

	<h2>Notes Added or Removed</h2>
	<div class="settingsGroup">
		<SettingView setting={settings.updateGraphAutomatically} />
	</div>

	<h2>Previews</h2>
	<div class="settingsGroup">
		<SettingView setting={settings.previewGraphNodesOnHover} />
		<SettingView setting={settings.graphPreviewDelay} />
	</div>
</main>
