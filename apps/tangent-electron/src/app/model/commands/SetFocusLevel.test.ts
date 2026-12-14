import { describe, expect, it } from 'vitest'

import { FocusLevel } from 'common/dataTypes/TangentInfo'
import SidebarState, { SidebarMode } from 'common/SidebarState'
import { WritableStore } from 'common/stores'
import type { TreeNode } from 'common/trees'
import type { Workspace } from '..'
import SetFocusLevelCommand from './SetFocusLevel'

function makeFocusWorkspace(focusLevel = FocusLevel.Thread, hasCurrentNode = true) {
	const currentNode: TreeNode = hasCurrentNode ? { name: 'Note', path: 'root/Note.md', fileType: '.md' } : null
	return {
		viewState: {
			tangent: {
				focusLevel: new WritableStore(focusLevel),
				currentNode: new WritableStore(currentNode)
			},
			leftSidebar: new SidebarState(),
			targetFocusModeLevel: new WritableStore(FocusLevel.Typewriter)
		}
	} as unknown as Workspace
}

describe('SetFocusLevelCommand', () => {
	it('Should move between Thread, Map and Graph', () => {
		const workspace = makeFocusWorkspace()
		const command = new SetFocusLevelCommand(workspace)
		const focusLevel = workspace.viewState.tangent.focusLevel

		command.execute({ targetFocusLevel: FocusLevel.Map })
		expect(focusLevel.value).toBe(FocusLevel.Map)

		command.execute({ targetFocusLevel: FocusLevel.Graph })
		expect(focusLevel.value).toBe(FocusLevel.Graph)

		command.execute({ targetFocusLevel: FocusLevel.Map })
		expect(focusLevel.value).toBe(FocusLevel.Map)

		command.execute({ targetFocusLevel: FocusLevel.Thread })
		expect(focusLevel.value).toBe(FocusLevel.Thread)
	})

	it('Should toggle Graph on and back to Thread, like Map', () => {
		for (const target of [FocusLevel.Map, FocusLevel.Graph]) {
			const workspace = makeFocusWorkspace()
			const command = new SetFocusLevelCommand(workspace, { targetFocusLevel: target, toggle: true })
			const focusLevel = workspace.viewState.tangent.focusLevel

			command.execute()
			expect(focusLevel.value).toBe(target)
			command.execute()
			expect(focusLevel.value).toBe(FocusLevel.Thread)
		}
	})

	it('Should leave the sidebar alone between Thread, Map and Graph', () => {
		const workspace = makeFocusWorkspace()
		const command = new SetFocusLevelCommand(workspace)
		const sidebar = workspace.viewState.leftSidebar
		sidebar.mode.set(SidebarMode.pinned)

		command.execute({ targetFocusLevel: FocusLevel.Map })
		command.execute({ targetFocusLevel: FocusLevel.Graph })
		command.execute({ targetFocusLevel: FocusLevel.Thread })
		expect(sidebar.mode.value).toBe(SidebarMode.pinned)
	})

	it('Should treat entering a focus mode from Graph like entering it from Thread', () => {
		const results = [FocusLevel.Thread, FocusLevel.Map, FocusLevel.Graph].map(start => {
			const workspace = makeFocusWorkspace(start)
			const command = new SetFocusLevelCommand(workspace)
			const sidebar = workspace.viewState.leftSidebar
			sidebar.mode.set(SidebarMode.pinned)
			sidebar.lastFocusedMode.set(SidebarMode.closed)

			command.execute({ targetFocusLevel: FocusLevel.File })
			return [workspace.viewState.tangent.focusLevel.value, sidebar.mode.value]
		})

		expect(results[0]).toEqual([FocusLevel.File, SidebarMode.closed])
		expect(results[1]).toEqual(results[0])
		expect(results[2]).toEqual(results[0])
	})

	it('Should only allow focus modes with a current note, but Graph without one', () => {
		const workspace = makeFocusWorkspace(FocusLevel.Thread, false)
		const command = new SetFocusLevelCommand(workspace)
		expect(command.canExecute({ targetFocusLevel: FocusLevel.File })).toBe(false)
		expect(command.canExecute({ targetFocusLevel: FocusLevel.Graph })).toBe(true)
	})

	it('Should offer Graph in the command palette', () => {
		const command = new SetFocusLevelCommand(makeFocusWorkspace(), null, true)
		const graphAction = command.getPaletteActions().find(a => a.name === 'Show Graph View')
		expect(graphAction?.context).toEqual({ targetFocusLevel: FocusLevel.Graph })
	})
})
