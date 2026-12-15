import GraphCommand from './GraphCommand'

export default class ReorganizeGraphCommand extends GraphCommand {
	async execute() {
		// Everyone's familiar positions are lost, so ask first
		const result = await this.workspace.api.system.messageDialog({
			title: 'Reorganize Graph',
			message: 'Lay out the whole graph afresh? Every note may move to a new position.',
			buttons: ['Cancel', 'Reorganize']
		})
		if (result.response !== 1) return

		await this.workspace.viewState.graphLayout.reorganize()
	}

	getLabel() {
		return 'Reorganize Graph'
	}

	getTooltip() {
		return 'Lays out the whole graph afresh, untangling it. Every note may move to a new position.'
	}
}
