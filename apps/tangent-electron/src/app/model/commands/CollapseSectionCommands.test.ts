import { describe, it, expect } from 'vitest'
import { buildFuzzySegementMatcher } from 'common/search'
// The model must load before the command, as it does in the app
import 'app/model'
import { CollapseCurrentSectionCommand } from './CollapseSectionCommands'

describe('CollapseCurrentSectionCommand', () => {
	// The Shortcuts settings list and search commands by getName()
	const name = CollapseCurrentSectionCommand.prototype.getName()

	it('can be found in the shortcuts list by what it does', () => {
		expect(name).toMatch(buildFuzzySegementMatcher('collapse current section'))
		expect(name).toMatch(buildFuzzySegementMatcher('expand current section'))
	})
})
