import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import fs from 'fs'
import os from 'os'
import path from 'path'
import { wait } from '@such-n-such/core'
import Workspace from 'main/Workspace'

describe('Workspace folder protection', () => {
	let parentPath: string = null
	let workspacePath: string = null
	let workspace: Workspace = null
	const messages: string[][] = []
	const handle = { postUserMessage: (...args: string[]) => messages.push(args) } as any

	beforeAll(async () => {
		// The index keeps real paths, and the temporary folder can be behind a link (e.g. /var on macOS)
		parentPath = await fs.promises.realpath(await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tangent-workspace-folder-')))
		workspacePath = path.join(parentPath, 'Workspace')
		await fs.promises.mkdir(path.join(workspacePath, 'Inner'), { recursive: true })
		await fs.promises.writeFile(path.join(workspacePath, 'Inner', 'Note.md'), 'Some text.')
		workspace = await Workspace.loadWorkspace(workspacePath)
	})

	afterAll(async () => {
		await workspace.watcherIdleHandle()
		await workspace.close()
		await fs.promises.rm(parentPath, { recursive: true, force: true })
	})

	async function entries() {
		return (await fs.promises.readdir(parentPath)).sort()
	}

	test('Should refuse to delete the workspace folder', async () => {
		await workspace.delete(workspacePath, handle)
		expect(await entries()).toEqual(['Workspace'])
		expect(fs.existsSync(path.join(workspacePath, 'Inner', 'Note.md'))).toBe(true)
		expect(messages.pop()?.[1]).toBe('Could Not Delete')
	})

	test('Should refuse to move the workspace folder', async () => {
		await workspace.move(workspacePath, path.join(parentPath, 'Moved'), handle)
		expect(await entries()).toEqual(['Workspace'])
		expect(messages.pop()?.[1]).toBe('Could Not Move')
	})

	test('Should refuse to duplicate the workspace folder', async () => {
		await workspace.copy(workspacePath, undefined, handle)
		expect(await entries()).toEqual(['Workspace'])
		expect(messages.pop()?.[1]).toBe('Could Not Duplicate')
	})

	test('Should still delete a folder inside the workspace', async () => {
		await workspace.delete(path.join(workspacePath, 'Inner'), handle)
		await wait(160)
		await workspace.watcherIdleHandle()
		expect(fs.existsSync(path.join(workspacePath, 'Inner'))).toBe(false)
		expect(messages).toEqual([])
	})
})
