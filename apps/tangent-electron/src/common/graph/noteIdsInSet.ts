import { noteExtensionMatch } from 'common/fileExtensions'
import type { TreeNodeOrReference } from 'common/nodeReferences'
import paths from 'common/paths'
import { pathToGraphId } from './buildGraph'

/**
 * The graph ids of the notes among a set's items. A section counts as its whole note, and anything
 * that isn't a note is left out.
 * @param root The path of the workspace
 */
export function noteIdsInSet(root: string, items: TreeNodeOrReference[]): Set<string> {
	const notes = items.filter(item => paths.extname(item.path)?.match(noteExtensionMatch))
	return new Set(notes.map(note => pathToGraphId(root, note.path)).filter(id => id))
}
