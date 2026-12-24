import type { QueryError } from '@such-n-such/tangent-query-parser'

import { StructureType } from 'common/indexing/indexTypes'
import { WritableStore } from 'common/stores'
import { DirectoryStore, type TreeNode } from 'common/trees'
import type { UserMessage } from 'common/WindowApi'
import type Workspace from './Workspace'

export const root = 'root'

/** A note linking to other notes by name */
export function note(name: string, links: string[] = []): TreeNode {
	return {
		name,
		path: `${root}/${name}.md`,
		fileType: '.md',
		meta: {
			uuid: '',
			structure: links.map((link, index) => ({
				type: StructureType.Link,
				form: 'wiki',
				href: link,
				start: index,
				end: index + 1,
				to: `${root}/${link}.md`,
				context: `See [[${link}]]`
			}))
		}
	}
}

/** What the fake workspace's queries return, by query */
export const queryResults: { [query: string]: { items?: { path: string }[], errors?: QueryError[] } } = {
	'Notes with #first': { items: [{ path: `${root}/A.md` }, { path: `${root}/B.md` }] },
	'Notes with #last': { items: [{ path: `${root}/C.md` }] },
	'Notes with (': { errors: [{ start: 11, end: 12, message: 'The query isn\'t finished.' }] },
	'todo': { errors: [{ start: 0, end: 4, message: 'Unexpected token "todo". Expected a: "keyword.other.form"' }] }
}

export interface FakeWorkspace {
	workspace: Workspace
	files: TreeNode
	store: DirectoryStore
	saved: string[]
	messages: UserMessage[]
	stored: { text: string }
	hasSavedLayout: WritableStore<boolean>
	updateAutomatically: WritableStore<boolean>
}

export function makeWorkspace(notes: TreeNode[], storedText: string = null, hadSavedLayout = false): FakeWorkspace {
	const updateAutomatically = new WritableStore(false)
	const files: TreeNode = { name: root, path: root, fileType: 'folder', children: notes }
	const store = new DirectoryStore(files)
	const saved: string[] = []
	const messages: UserMessage[] = []
	const stored = { text: storedText }
	const workspace = {
		directoryStore: Object.assign(store, { files }),
		settings: { updateGraphAutomatically: updateAutomatically },
		api: {
			graph: {
				loadLayout: async () => stored.text,
				saveLayout: (text: string) => {
					saved.push(text)
					stored.text = text
				}
			},
			postMessage: (message: UserMessage) => messages.push(message),
			query: {
				resultsForQuery: async (query: string) => queryResults[query] ?? { items: [] }
			}
		}
	} as unknown as Workspace
	return { workspace, files, store, saved, messages, stored, hasSavedLayout: new WritableStore(hadSavedLayout), updateAutomatically }
}
