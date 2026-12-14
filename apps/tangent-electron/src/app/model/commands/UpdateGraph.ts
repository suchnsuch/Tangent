import type { Workspace } from '..'
import type { CommandOptions } from './Command'
import WorkspaceCommand from './WorkspaceCommand'

export default class UpdateGraphCommand extends WorkspaceCommand {
	constructor(workspace: Workspace, options?: CommandOptions) {
		super(workspace, { group: 'Graph', ...options })

		workspace.viewState.graphLayout.stale.subscribe(() => this.alertDirty())
	}

	canExecute() {
		return this.workspace.viewState.graphLayout.stale.value != null
	}

	execute() {
		this.workspace.viewState.graphLayout.update()
	}

	getLabel() {
		return 'Update Graph'
	}

	getTooltip() {
		return 'Updates the graph to match your notes, placing new notes without moving any others.'
	}
}
