import { describe, expect, it } from 'vitest'

import { FocusLevel } from 'common/dataTypes/TangentInfo'
import SidebarState from 'common/SidebarState'
import { WritableStore } from 'common/stores'
import type { Workspace } from '..'
import ToggleFocusModeCommand from './ToggleFocusMode'

function makeFocusWorkspace(focusLevel: FocusLevel) {
	return {
		viewState: {
			tangent: {
				focusLevel: new WritableStore(focusLevel),
				currentNode: new WritableStore({ name: 'Note', path: 'root/Note.md', fileType: '.md' })
			},
			leftSidebar: new SidebarState(),
			targetFocusModeLevel: new WritableStore(FocusLevel.Typewriter)
		}
	} as unknown as Workspace
}

describe('ToggleFocusModeCommand', () => {
	it('Should enter the last focus mode from Thread, Map or Graph', () => {
		for (const start of [FocusLevel.Thread, FocusLevel.Map, FocusLevel.Graph]) {
			const workspace = makeFocusWorkspace(start)
			new ToggleFocusModeCommand(workspace).execute({})
			expect(workspace.viewState.tangent.focusLevel.value).toBe(FocusLevel.Typewriter)
		}
	})

	it('Should return to Thread when toggled off', () => {
		const workspace = makeFocusWorkspace(FocusLevel.Graph)
		const command = new ToggleFocusModeCommand(workspace)
		command.execute({})
		command.execute({})
		expect(workspace.viewState.tangent.focusLevel.value).toBe(FocusLevel.Thread)
	})

	it('Should not remember Map or Graph as the focus mode to return to', () => {
		const workspace = makeFocusWorkspace(FocusLevel.Thread)
		new ToggleFocusModeCommand(workspace)
		const focusLevel = workspace.viewState.tangent.focusLevel

		focusLevel.set(FocusLevel.Paragraph)
		focusLevel.set(FocusLevel.Map)
		focusLevel.set(FocusLevel.Graph)
		expect(workspace.viewState.targetFocusModeLevel.value).toBe(FocusLevel.Paragraph)
	})
})
