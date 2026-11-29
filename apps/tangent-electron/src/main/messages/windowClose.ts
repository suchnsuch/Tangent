export interface WindowCloseOptions {
	canCloseLastWindow?: boolean
}

export function shouldCloseWindow(
	windowCount: number,
	options?: WindowCloseOptions
): boolean {
	if (options?.canCloseLastWindow === false && windowCount <= 1) {
		return false
	}
	return true
}
