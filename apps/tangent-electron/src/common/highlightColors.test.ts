import { describe, expect, it } from 'vitest'

import { highlightColorNames, highlightColorVariable, isHighlightColorName } from './highlightColors'

describe('highlightColorVariable', () => {
	it('Should map each name to its theme variable', () => {
		expect(highlightColorVariable('red')).toBe('var(--highlightRedBGColor)')
		expect(highlightColorVariable('purple')).toBe('var(--highlightPurpleBGColor)')
		expect(highlightColorNames.map(highlightColorVariable).every(v => v?.startsWith('var(--highlight'))).toBe(true)
	})

	it('Should reject unknown names and raw colors', () => {
		expect(highlightColorVariable('#ff0000')).toBeNull()
		expect(highlightColorVariable('Red')).toBeNull()
		expect(isHighlightColorName('teal')).toBe(false)
	})
})
