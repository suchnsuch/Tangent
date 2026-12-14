/** The theme's named highlight colors, as used by text highlights and graph groups */
export const highlightColorNames = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'gray'] as const

export type HighlightColorName = typeof highlightColorNames[number]

export function isHighlightColorName(value: unknown): value is HighlightColorName {
	return highlightColorNames.includes(value as HighlightColorName)
}

/**
 * The CSS value for a named highlight color, so it follows the current theme
 * @returns e.g. `var(--highlightRedBGColor)`, or null for an unknown name
 */
export function highlightColorVariable(name: string): string {
	if (!isHighlightColorName(name)) return null
	return `var(--highlight${name[0].toUpperCase()}${name.substring(1)}BGColor)`
}
