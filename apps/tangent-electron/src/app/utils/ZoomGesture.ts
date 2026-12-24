/**
 * What a view does with a scroll that asks it to zoom: `wait` ignores it, `zoom` zooms the view,
 * and `leave` lets the event through, so that the focus level changes
 */
export type ZoomAction = 'wait' | 'zoom' | 'leave'

/** A zoom gesture ends once no scroll has come for this long, in milliseconds */
export const ZOOM_GESTURE_DELAY = 200

/**
 * Tells scrolls that zoom a view apart from ones that move on to another focus level.
 * A view doesn't start zooming with the gesture that opened it, and zooming it to its limit
 * doesn't leave it: that takes a new gesture.
 */
export default class ZoomGesture {
	private state: 'ignore-until-reset' | 'zoom-only' | 'zoom-or-focus' = 'ignore-until-reset'
	private timeout: ReturnType<typeof setTimeout> = null

	constructor() {
		this.restartTimeout()
	}

	/**
	 * Takes the next scroll of a gesture
	 * @param atLimit Whether the view can't zoom any further in the scroll's direction
	 */
	next(atLimit: boolean): ZoomAction {
		this.restartTimeout()
		if (this.state === 'ignore-until-reset') return 'wait'
		if (this.state === 'zoom-or-focus' && atLimit) {
			this.state = 'ignore-until-reset'
			return 'leave'
		}
		this.state = 'zoom-only'
		return 'zoom'
	}

	private restartTimeout() {
		if (this.timeout) clearTimeout(this.timeout)
		this.timeout = setTimeout(() => {
			this.state = 'zoom-or-focus'
		}, ZOOM_GESTURE_DELAY)
	}
}
