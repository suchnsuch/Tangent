import { describe, expect, it } from 'vitest'

import DeleteNodeCommand from './DeleteNode'
import { fakeFileWorkspace } from './fakeFileWorkspace'

describe('DeleteNodeCommand', () => {
	it('Should not delete the workspace folder', () => {
		const workspace = fakeFileWorkspace(workspace => workspace.root)
		const command = new DeleteNodeCommand(workspace)
		expect(command.canExecute()).toBe(false)
		command.execute({})
		command.execute({ target: workspace.root.path })
		expect(workspace.calls).toEqual([])
	})

	it('Should delete a folder inside the workspace', () => {
		const workspace = fakeFileWorkspace(workspace => workspace.inner)
		const command = new DeleteNodeCommand(workspace)
		expect(command.canExecute()).toBe(true)
		command.execute({})
		expect(workspace.calls).toEqual([['delete', workspace.inner.path]])
	})
})
