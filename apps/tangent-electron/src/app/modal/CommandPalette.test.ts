import { expect, it, vi } from 'vitest'
import { mount, tick, unmount } from 'svelte'
import IndexTreeStore from 'common/indexing/IndexTreeStore'
import type { TreeNode } from 'common/trees'
import CommandPalette from './CommandPalette.svelte'

it('limits a trailing slash to folders without changing subsequent file searches', async () => {
	const plans: TreeNode = {
		path: 'root/Projects/Plans', name: 'Plans', fileType: 'folder',
		children: [{ path: 'root/Projects/Plans/Notes.md', name: 'Notes', fileType: '.md' }]
	}
	const directoryStore = new IndexTreeStore({
		files: {
			path: 'root', name: 'root', fileType: 'folder',
			children: [
				{
					path: 'root/Projects', name: 'Projects', fileType: 'folder',
					children: [plans, { path: 'root/Projects/Plans.md', name: 'Plans', fileType: '.md' }]
				},
				{ path: 'root/Plans', name: 'Plans', fileType: 'folder', children: [] },
				{ path: 'root/.hidden', name: '.hidden', fileType: 'folder', children: [] }
			]
		},
		tags: { path: '#', name: '#', names: [], fileType: 'tag', children: [] }
	})
	const workspace = {
		directoryStore,
		commands: {
			createNewFile: { canExecute: () => true, getTooltip: () => '' },
			openQueryPane: { shortcuts: [] }
		},
		settings: { showPromptInstructions: { value: false } },
		navigateTo: vi.fn(),
		viewState: { modal: { close: vi.fn() } }
	}
	const target = document.createElement('div')
	document.body.appendChild(target)
	const palette = mount(CommandPalette, {
		target, props: { prefix: '' }, context: new Map([['workspace', workspace]])
	})
	const input = target.querySelector('input')
	async function search(text: string) {
		input.value = text
		input.dispatchEvent(new Event('input', { bubbles: true }))
		await tick()
		return Array.from(target.querySelectorAll('.path, .action'), item => item.textContent.trim())
	}

	try {
		const recent = await search('')
		const files = await search('plans')
		expect(files).toContain('Projects/Plans/Notes')
		expect(files).toContain('Create "plans"')
		expect(await search('proj/pla/')).toEqual(['Projects/Plans'])
		expect(await search('Projects/Plans//')).toEqual(['Projects/Plans'])
		expect((await search('/')).sort()).toEqual(['Plans', 'Projects', 'Projects/Plans'])
		expect(await search('plans')).toEqual(files)
		expect(await search('')).toEqual(recent)

		expect(await search('missing/')).toEqual([])
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }))
		await tick()
		await search('Projects/Plans/')
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }))
		expect(workspace.navigateTo).toHaveBeenCalledWith({ target: plans })
	}
	finally {
		await tick()
		await unmount(palette)
		target.remove()
	}
})
