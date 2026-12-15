import type { QueryError } from '@such-n-such/tangent-query-parser'

/**
 * Explains in plain words why a query can't be run, and what to write instead. Only the first error
 * is explained, as the ones after it usually follow from it.
 */
export function explainQueryErrors(query: string, errors: QueryError[]): string {
	const { start, message } = errors[0]
	// Only these list the parser's internal names; its other messages are readable
	if (!message.startsWith('Unexpected token')) return message

	const before = query.slice(0, start).trim()
	const rest = query.slice(start).trim()
	if (!before) return `Start with what to find, e.g. Notes ${exampleFor(rest)}`

	const keyword = before.match(/\b(named|with|in)$/i)?.[0].toLowerCase()
	const value = plainValue(rest)
	if (keyword && value) {
		return keyword === 'in'
			? `Put names of folders and notes in double brackets, e.g. ${clause(keyword, value)}`
			: `Put text in quotes, e.g. ${clause(keyword, value)}`
	}

	const word = rest.split(/\s/)[0]
	const problem = `"${word}" doesn't fit here.`
	// There's nothing to look for in e.g. a stray bracket
	return /[\p{L}\p{N}]/u.test(word)
		? `${problem} Use named, with or in before it, e.g. ${exampleFor(word)}`
		: problem
}

/** Text as a clause that finds notes by it, whether or not it already starts with a keyword */
function exampleFor(text: string) {
	if (/^not\s/i.test(text)) return `not ${exampleFor(text.slice(3).trim())}`
	const [, keyword, rest] = text.match(/^(named|with|in)\s+(.+)/i) ?? []
	if (keyword) return /^[\p{L}\p{N}]/u.test(rest) ? clause(keyword, plainValue(rest)) : text
	if (text.startsWith('#') || text.startsWith('[[')) return `with ${text}`
	return clause('named', plainValue(text) ?? text)
}

function clause(keyword: string, value: string) {
	if (keyword.toLowerCase() === 'in') return `${keyword} [[${value}]]`
	return value.includes('\'') ? `${keyword} "${value}"` : `${keyword} '${value}'`
}

/** The text up to the next part of the query, without any quotes or brackets, or null when there isn't any */
function plainValue(text: string): string {
	const [part] = text.split(/,|\s+(?:and|or|not|named|with|in)\b/i)
	const value = part.replace(/^['"[(]+|['"\])]+$/g, '').trim()
	return /^[\p{L}\p{N}]/u.test(value) ? value : null
}
