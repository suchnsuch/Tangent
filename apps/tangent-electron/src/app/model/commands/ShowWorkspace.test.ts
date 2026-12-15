import { describe, expect, it } from 'vitest'

import type { NavigationData } from 'app/events'
import type { Workspace } from '..'
import ShowWorkspaceCommand from './ShowWorkspace'

describe('ShowWorkspaceCommand', () => {
	it('Should open the workspace folder', () => {
		const root = { path: '/Workspace' }
		const navigations: NavigationData[] = []
		new ShowWorkspaceCommand({
			directoryStore: { files: root },
			navigateTo: (nav: NavigationData) => navigations.push(nav)
		} as unknown as Workspace).execute()
		expect(navigations).toEqual([{ target: root }])
	})
})
