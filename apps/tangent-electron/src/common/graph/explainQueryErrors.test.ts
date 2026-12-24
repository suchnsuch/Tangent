import { describe, expect, it } from 'vitest'

import { explainQueryErrors } from './explainQueryErrors'

/** An error like the parser's for a token, which often includes the space before it */
function unexpected(query: string, token: string) {
	const start = query.indexOf(token)
	return { start, end: start + token.length, message: `Unexpected token "${token}". Expected a: "keyword.other.form"` }
}

describe('explainQueryErrors', () => {
	// What was typed, the part the parser stopped at, and what Tangent tells you to write instead
	it.each([
		{ typed: 'todo', stoppedAt: 'todo', says: 'Start with what to find, e.g. Notes named \'todo\'' },
		{ typed: '#work', stoppedAt: '#', says: 'Start with what to find, e.g. Notes with #work' },
		{ typed: 'named \'Recipes\'', stoppedAt: 'named', says: 'Start with what to find, e.g. Notes named \'Recipes\'' },
		{ typed: 'not in [[Recipes]]', stoppedAt: 'not', says: 'Start with what to find, e.g. Notes not in [[Recipes]]' },
		{ typed: 'Notes named Recipes', stoppedAt: ' Recipes', says: 'Put text in quotes, e.g. named \'Recipes\'' },
		{ typed: 'named Recipes', stoppedAt: 'named', says: 'Start with what to find, e.g. Notes named \'Recipes\'' },
		{ typed: 'Notes named Mom\'s Recipes', stoppedAt: ' Mom', says: 'Put text in quotes, e.g. named "Mom\'s Recipes"' },
		{ typed: 'Notes named Recipes and todo', stoppedAt: ' Recipes', says: 'Put text in quotes, e.g. named \'Recipes\'' },
		{ typed: 'Notes named [[Recipes]]', stoppedAt: '[[', says: 'Put text in quotes, e.g. named \'Recipes\'' },
		{ typed: 'Notes with todo', stoppedAt: ' todo', says: 'Put text in quotes, e.g. with \'todo\'' },
		{ typed: 'Notes named Café Ideas', stoppedAt: ' Café Ideas', says: 'Put text in quotes, e.g. named \'Café Ideas\'' },
		{ typed: 'Notes in Year-End', stoppedAt: ' Year-End', says: 'Put names of folders and notes in double brackets, e.g. in [[Year-End]]' },
		{ typed: 'Notes in \'Year-End\'', stoppedAt: '\'', says: 'Put names of folders and notes in double brackets, e.g. in [[Year-End]]' },
		{ typed: 'Notes )', stoppedAt: ')', says: '")" doesn\'t fit here.' },
		{ typed: 'Notes #work', stoppedAt: '#', says: '"#work" doesn\'t fit here. Use named, with or in before it, e.g. with #work' },
		{ typed: 'Notes named \'a\' foo', stoppedAt: ' foo', says: '"foo" doesn\'t fit here. Use named, with or in before it, e.g. named \'foo\'' }
	])('Should explain what to write instead of $typed', ({ typed, stoppedAt, says }) => {
		expect(explainQueryErrors(typed, [unexpected(typed, stoppedAt)])).toBe(says)
	})

	it('Should only explain the first error', () => {
		const query = 'Notes #work'
		expect(explainQueryErrors(query, [unexpected(query, '#'), unexpected(query, 'work')])).toContain('"#work"')
	})

	it('Should keep messages that are already readable', () => {
		const message = 'Value "Recipes" was not closed. Expected a `\'` to end the value.'
		expect(explainQueryErrors('Notes named \'Recipes', [{ start: 12, end: 20, message }])).toBe(message)
	})
})
