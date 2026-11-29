import { describe, expect, it } from 'vitest'

import { shouldCloseWindow } from './windowClose'

describe('shouldCloseWindow', () => {
	it('closes by default when options are omitted', () => {
		expect(shouldCloseWindow(1)).toBe(true)
		expect(shouldCloseWindow(2)).toBe(true)
	})

	it('closes by default when canCloseLastWindow is omitted', () => {
		expect(shouldCloseWindow(1, {})).toBe(true)
	})

	it('closes the last window when canCloseLastWindow is true', () => {
		expect(shouldCloseWindow(1, { canCloseLastWindow: true })).toBe(true)
	})

	it('does not close the last window when canCloseLastWindow is false', () => {
		expect(shouldCloseWindow(1, { canCloseLastWindow: false })).toBe(false)
		expect(shouldCloseWindow(0, { canCloseLastWindow: false })).toBe(false)
	})

	it('closes the window when other windows are open and canCloseLastWindow is false', () => {
		expect(shouldCloseWindow(2, { canCloseLastWindow: false })).toBe(true)
		expect(shouldCloseWindow(3, { canCloseLastWindow: false })).toBe(true)
	})
})
