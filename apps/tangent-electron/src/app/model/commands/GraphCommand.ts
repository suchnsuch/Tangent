import type { Workspace } from '..'
import type GraphViewState from '../GraphViewState'
import type { CommandContext, CommandOptions } from './Command'
import WorkspaceCommand from './WorkspaceCommand'

export interface GraphCommandContext extends CommandContext {
	/** The graph to act on, or the one in use when left out */
	graph?: GraphViewState
}

/** A command that acts on one graph, whether full-screen or a lens */
export default abstract class GraphCommand extends WorkspaceCommand {
	constructor(workspace: Workspace, options?: CommandOptions) {
		super(workspace, { group: 'Graph', ...options })

		workspace.viewState.graphInUse.subscribe(() => this.alertDirty())
	}

	protected graphFrom(context?: GraphCommandContext) {
		return context?.graph ?? this.workspace.viewState.graphInUse.value
	}

	canExecute(context?: GraphCommandContext) {
		return this.graphFrom(context) != null
	}
}
