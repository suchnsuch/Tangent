import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import ZoomGesture, { ZOOM_GESTURE_DELAY } from './ZoomGesture'

describe('ZoomGesture', () => {
	beforeEach(() => { vi.useFakeTimers() })
	afterEach(() => { vi.useRealTimers() })

	function makeReady() {
		const gesture = new ZoomGesture()
		vi.advanceTimersByTime(ZOOM_GESTURE_DELAY)
		return gesture
	}

	it('Should wait out the gesture that opened the view', () => {
		const gesture = new ZoomGesture()
		expect(gesture.next(false)).toBe('wait')
		vi.advanceTimersByTime(ZOOM_GESTURE_DELAY - 1)
		// Each scroll keeps the gesture going
		expect(gesture.next(true)).toBe('wait')
		vi.advanceTimersByTime(ZOOM_GESTURE_DELAY - 1)
		expect(gesture.next(false)).toBe('wait')
		vi.advanceTimersByTime(ZOOM_GESTURE_DELAY)
		expect(gesture.next(false)).toBe('zoom')
	})

	it('Should leave when a new gesture starts at the limit, then wait it out', () => {
		const gesture = makeReady()
		expect(gesture.next(true)).toBe('leave')
		expect(gesture.next(true)).toBe('wait')
		expect(gesture.next(false)).toBe('wait')
	})

	it('Should not leave when the limit is reached partway through a gesture', () => {
		const gesture = makeReady()
		expect(gesture.next(false)).toBe('zoom')
		expect(gesture.next(true)).toBe('zoom')
		vi.advanceTimersByTime(ZOOM_GESTURE_DELAY)
		expect(gesture.next(true)).toBe('leave')
	})
})
