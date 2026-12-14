import { describe, expect, it } from 'vitest'

import FolderInfo from 'common/dataTypes/FolderInfo'
import GraphLensSettings from './GraphLensSettings'

describe('GraphLensSettings', () => {
	it('Should survive saving and loading with its set', () => {
		const info = new FolderInfo({ json: null })
		const settings = new GraphLensSettings()
		settings.name.set('Work')
		info.lensSettings.add(settings)
		info.lensSettings.add(new GraphLensSettings())

		const loaded = new FolderInfo({ json: JSON.parse(JSON.stringify(info.getRawValues('file'))) })
		const [first, second] = loaded.lensSettings.value as GraphLensSettings[]
		expect(first).toBeInstanceOf(GraphLensSettings)
		expect(first.name.value).toBe('Work')
		expect(second).toBeInstanceOf(GraphLensSettings)
	})
})
