import { describe, expect, it } from 'vitest'

import { FocusLevel } from './TangentInfo'

describe('FocusLevel', () => {
	it('Should order Graph below Map', () => {
		expect(FocusLevel.allFocusLevels).toEqual([
			FocusLevel.Graph,
			FocusLevel.Map,
			FocusLevel.Thread,
			FocusLevel.File,
			FocusLevel.Typewriter,
			FocusLevel.Paragraph,
			FocusLevel.Line,
			FocusLevel.Sentence
		])
		expect(FocusLevel.Lowest).toBe(FocusLevel.Graph)
	})

	it('Should name every focus level', () => {
		expect(FocusLevel.getFullName(FocusLevel.Graph)).toBe('Graph View')
		expect(FocusLevel.getFullName(FocusLevel.Map)).toBe('Map View')
		expect(FocusLevel.getFullName(FocusLevel.Thread)).toBe('Thread View')
		expect(FocusLevel.getFullName(FocusLevel.File, false)).toBe('File focus mode')
	})

	it('Should keep focus modes unchanged', () => {
		expect(FocusLevel.focusModeFocusLevels).toEqual([
			FocusLevel.File,
			FocusLevel.Typewriter,
			FocusLevel.Paragraph,
			FocusLevel.Line,
			FocusLevel.Sentence
		])
	})
})

describe('zoomFocusLevel', () => {
	it('Should enter Graph when zooming out from Map', () => {
		expect(FocusLevel.zoomFocusLevel(FocusLevel.Map, -1)).toBe(FocusLevel.Graph)
	})

	it('Should return to Map when zooming in from Graph', () => {
		expect(FocusLevel.zoomFocusLevel(FocusLevel.Graph, 1)).toBe(FocusLevel.Map)
	})

	it('Should stop at Graph and Sentence', () => {
		expect(FocusLevel.zoomFocusLevel(FocusLevel.Graph, -1)).toBe(FocusLevel.Graph)
		expect(FocusLevel.zoomFocusLevel(FocusLevel.Sentence, 1)).toBe(FocusLevel.Sentence)
	})

	it('Should move between Thread, Map and the focus modes as before', () => {
		expect(FocusLevel.zoomFocusLevel(FocusLevel.Thread, -1)).toBe(FocusLevel.Map)
		expect(FocusLevel.zoomFocusLevel(FocusLevel.Map, 1)).toBe(FocusLevel.Thread)
		expect(FocusLevel.zoomFocusLevel(FocusLevel.Thread, 1)).toBe(FocusLevel.File)
		expect(FocusLevel.zoomFocusLevel(FocusLevel.File, -1)).toBe(FocusLevel.Thread)
		expect(FocusLevel.zoomFocusLevel(FocusLevel.Line, 1)).toBe(FocusLevel.Sentence)
	})
})
