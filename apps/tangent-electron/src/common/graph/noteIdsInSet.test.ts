import { describe, expect, it } from 'vitest'

import type { TreeNode } from 'common/trees'
import { noteIdsInSet } from './noteIdsInSet'

const root = '/workspace'

function file(path: string, fileType: string): TreeNode {
	return { name: path, path: `${root}/${path}`, fileType }
}

describe('noteIdsInSet', () => {
	it('Should turn notes into their graph ids', () => {
		const items = [file('A.md', '.md'), file('Folder/B.md', '.md')]
		expect([...noteIdsInSet(root, items)]).toEqual(['A.md', 'Folder/B.md'])
	})

	it('Should count sections of one note as that note', () => {
		const items = [
			{ path: `${root}/A.md`, start: 0, end: 10 },
			{ path: `${root}/A.md`, start: 20, end: 30 }
		]
		expect([...noteIdsInSet(root, items)]).toEqual(['A.md'])
	})

	it('Should leave out images, folders, tags and anything outside the workspace', () => {
		const items = [
			file('Image.png', '.png'),
			file('Folder', 'folder'),
			{ name: 'work', path: '#/work', fileType: 'tag' },
			{ path: '/elsewhere/A.md' }
		]
		expect(noteIdsInSet(root, items).size).toBe(0)
	})

	it('Should be empty for an empty set', () => {
		expect(noteIdsInSet(root, []).size).toBe(0)
	})
})
