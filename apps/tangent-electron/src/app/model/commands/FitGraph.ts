import GraphCommand, { type GraphCommandContext } from './GraphCommand'

export default class FitGraphCommand extends GraphCommand {
	execute(context?: GraphCommandContext) {
		this.graphFrom(context).fit()
	}

	getLabel() {
		return 'Fit Graph to Window'
	}

	getTooltip() {
		return 'Zooms and pans the graph so that every note it shows is visible.'
	}
}
