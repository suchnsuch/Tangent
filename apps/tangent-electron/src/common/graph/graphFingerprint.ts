import { edgeKey, type Graph } from './graphTypes'
import { hashString } from './seededRandom'

/**
 * A stable hash of a graph's node and edge set. Names are ignored, as they don't affect the layout.
 */
export function graphFingerprint(graph: Graph): string {
	const parts: string[] = []
	for (const node of graph.nodes) parts.push(node.id)
	parts.push('')
	for (const edge of graph.edges) parts.push(edgeKey(edge))
	// Two independent hashes make an accidental collision vanishingly unlikely
	const text = parts.join('\u0000')
	return hashString(text).toString(16).padStart(8, '0') + hashString('\u0001' + text).toString(16).padStart(8, '0')
}
