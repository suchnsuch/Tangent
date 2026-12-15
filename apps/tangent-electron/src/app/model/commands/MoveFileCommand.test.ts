import { describe, expect, it } from 'vitest'

import MoveFileCommand from './MoveFileCommand'
import { fakeFileWorkspace } from './fakeFileWorkspace'

describe('MoveFileCommand', () => {
	it('Should not move the workspace folder', () => {
		const workspace = fakeFileWorkspace(workspace => workspace.root)
		const command = new MoveFileCommand(workspace)
		expect(command.canExecute()).toBe(false)
		command.execute({})
		command.execute({ subject: workspace.root, target: workspace.inner })
		expect(workspace.calls).toEqual([])
	})

	it('Should move a note into another folder', () => {
		const workspace = fakeFileWorkspace(workspace => workspace.note)
		const command = new MoveFileCommand(workspace)
		expect(command.canExecute()).toBe(true)
		command.execute({ target: workspace.inner })
		expect(workspace.calls).toEqual([['move', workspace.note.path, '/Workspace/Inner/Note.md']])
	})
})
