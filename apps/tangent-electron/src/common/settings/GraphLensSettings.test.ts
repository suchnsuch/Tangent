import { describe, expect, it } from 'vitest'

import FolderInfo from 'common/dataTypes/FolderInfo'
import GraphLensSettings from './GraphLensSettings'

describe('GraphLensSettings', () => {
	it('Should survive saving and loading with its set', () => {
		const info = new FolderInfo({ json: null })
		const settings = new GraphLensSettings()
		settings.name.set('Work')
		settings.showTags.set(false)
		settings.showUnresolved.set(false)
		settings.orphans.set('hide')
		settings.scope.set('Notes with #work')
		settings.groups.set([{ query: 'Notes with #work', color: 'blue' }])
		info.lensSettings.add(settings)
		info.lensSettings.add(new GraphLensSettings())

		const loaded = new FolderInfo({ json: JSON.parse(JSON.stringify(info.getRawValues('file'))) })
		const [first, second] = loaded.lensSettings.value as GraphLensSettings[]
		expect(first).toBeInstanceOf(GraphLensSettings)
		expect(first.name.value).toBe('Work')
		expect(first.showTags.value).toBe(false)
		expect(first.showUnresolved.value).toBe(false)
		expect(first.orphans.value).toBe('hide')
		expect(first.scope.value).toBe('Notes with #work')
		expect(first.groups.value).toEqual([{ query: 'Notes with #work', color: 'blue' }])
		// Each lens keeps its own
		expect(second.showTags.value).toBe(true)
		expect(second.scope.value).toBe('')
	})
})
