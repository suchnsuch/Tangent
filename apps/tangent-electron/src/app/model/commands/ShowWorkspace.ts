import type { CommandContext } from './Command'
import WorkspaceCommand from './WorkspaceCommand'

export default class ShowWorkspaceCommand extends WorkspaceCommand {
	execute(context?: CommandContext) {
		this.workspace.navigateTo({ target: this.workspace.directoryStore.files })
	}

	getLabel(context?: CommandContext) {
		return 'Show Workspace'
	}

	getTooltip(context?: CommandContext) {
		return 'Opens the whole workspace as a set, with the same lenses as any folder.'
	}
}
