import { describe, expect, it } from 'vitest'

import DuplicateNodeCommand from './DuplicateNode'
import { fakeFileWorkspace } from './fakeFileWorkspace'

describe('DuplicateNodeCommand', () => {
	it('Should not duplicate the workspace folder', () => {
		const workspace = fakeFileWorkspace(workspace => workspace.root)
		const command = new DuplicateNodeCommand(workspace)
		expect(command.canExecute()).toBe(false)
		expect(command.canExecuteFromShortcut('Mod+Shift+D')).toBe(false)
		command.execute({ target: workspace.root })
		expect(workspace.calls).toEqual([])
	})

	it('Should duplicate a folder inside the workspace', () => {
		const workspace = fakeFileWorkspace(workspace => workspace.inner)
		const command = new DuplicateNodeCommand(workspace)
		expect(command.canExecuteFromShortcut('Mod+Shift+D')).toBe(true)
		command.execute({ selectNewFile: false })
		expect(workspace.calls).toEqual([['copy', workspace.inner.path, workspace.inner.path]])
	})
})
