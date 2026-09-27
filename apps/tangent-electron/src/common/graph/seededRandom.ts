/**
 * Creates a deterministic random number generator (mulberry32).
 * @returns A function giving numbers in `[0, 1)`
 */
export function mulberry32(seed: number): () => number {
	let state = seed >>> 0
	return () => {
		state = (state + 0x6D2B79F5) >>> 0
		let t = state
		t = Math.imul(t ^ (t >>> 15), t | 1)
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}

/**
 * Hashes a string to an unsigned 32-bit integer (FNV-1a).
 * Stable across platforms and runs, so it can seed positions from paths.
 */
export function hashString(value: string): number {
	let hash = 0x811C9DC5
	for (let i = 0; i < value.length; i++) {
		hash ^= value.charCodeAt(i)
		hash = Math.imul(hash, 0x01000193)
	}
	return hash >>> 0
}
