import { describe, expect, it } from 'vitest'

import { hashString, mulberry32 } from './seededRandom'

function take(random: () => number, count: number) {
	return Array.from({ length: count }, () => random())
}

describe('mulberry32', () => {
	it('Should give identical sequences for the same seed', () => {
		expect(take(mulberry32(42), 20)).toEqual(take(mulberry32(42), 20))
	})

	it('Should give different sequences for different seeds', () => {
		expect(take(mulberry32(1), 5)).not.toEqual(take(mulberry32(2), 5))
	})

	it('Should stay within [0, 1)', () => {
		for (const value of take(mulberry32(7), 1000)) {
			expect(value).toBeGreaterThanOrEqual(0)
			expect(value).toBeLessThan(1)
		}
	})
})

describe('hashString', () => {
	it('Should give known values', () => {
		// FNV-1a reference values
		expect(hashString('')).toBe(0x811C9DC5)
		expect(hashString('a')).toBe(0xE40C292C)
	})

	it('Should give different hashes for different paths', () => {
		expect(hashString('A.md')).not.toBe(hashString('B.md'))
	})
})
