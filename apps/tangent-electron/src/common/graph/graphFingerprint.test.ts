import { describe, expect, it } from 'vitest'

import { graphFingerprint } from './graphFingerprint'
import { makeGraph } from './graphTestData'

describe('graphFingerprint', () => {
	const base = makeGraph(['A.md', 'B.md', 'C.md'], [['A.md', 'B.md'], ['B.md', 'C.md']])

	it('Should be equal for identical graphs', () => {
		const same = makeGraph(['A.md', 'B.md', 'C.md'], [['A.md', 'B.md'], ['B.md', 'C.md']])
		expect(graphFingerprint(same)).toBe(graphFingerprint(base))
	})

	it('Should change when a node or edge changes', () => {
		const withNode = makeGraph(['A.md', 'B.md', 'C.md', 'D.md'], [['A.md', 'B.md'], ['B.md', 'C.md']])
		const withEdge = makeGraph(['A.md', 'B.md', 'C.md'], [['A.md', 'B.md'], ['A.md', 'C.md'], ['B.md', 'C.md']])
		const withKind = makeGraph(['A.md', 'B.md', 'C.md'], [['A.md', 'B.md', 'embed'], ['B.md', 'C.md']])
		expect(graphFingerprint(withNode)).not.toBe(graphFingerprint(base))
		expect(graphFingerprint(withEdge)).not.toBe(graphFingerprint(base))
		expect(graphFingerprint(withKind)).not.toBe(graphFingerprint(base))
	})
})
