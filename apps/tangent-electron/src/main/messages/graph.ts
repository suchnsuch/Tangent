import { ipcMain } from 'electron'
import Logger from 'js-logger'
import { getWindowHandle } from 'main/workspaces'

const log = Logger.get('graph')

ipcMain.handle('loadGraphLayout', async event => {
	const workspace = getWindowHandle(event.sender)?.workspace
	if (!workspace) return null
	return workspace.readGraphLayout()
})

ipcMain.on('saveGraphLayout', async (event, text: string) => {
	const workspace = getWindowHandle(event.sender)?.workspace
	if (!workspace || typeof text !== 'string') return
	try {
		await workspace.writeGraphLayout(text)
	}
	catch (err) {
		log.error('Failed to save the graph layout', err)
	}
})
