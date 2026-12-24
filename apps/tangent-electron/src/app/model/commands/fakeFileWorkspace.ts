import { WritableStore } from 'common/stores'
import type { TreeNode } from 'common/trees'
import type Workspace from '../Workspace'

/** Just enough of a workspace for the file commands: a root holding a folder and a note */
export interface FakeFileWorkspace extends Workspace {
	readonly root: TreeNode
	readonly inner: TreeNode
	readonly note: TreeNode
	/** Every file call the commands made, as `[name, ...paths]` */
	readonly calls: string[][]
}

/**
 * @param current Picks the current pane's node
 */
export function fakeFileWorkspace(current: (workspace: FakeFileWorkspace) => TreeNode): FakeFileWorkspace {
	const root = { name: 'Workspace', path: '/Workspace', fileType: 'folder' } as TreeNode
	const inner = { name: 'Inner', path: '/Workspace/Inner', fileType: 'folder' } as TreeNode
	const note = { name: 'Note', path: '/Workspace/Note.md', fileType: '.md' } as TreeNode
	const calls: string[][] = []
	const record = (name: string) => (...paths: string[]) => {
		calls.push([name, ...paths])
		return Promise.resolve()
	}

	const currentNode = new WritableStore<TreeNode>(null)
	const workspace = {
		root,
		inner,
		note,
		calls,
		directoryStore: {
			files: root,
			get: (path: string) => [root, inner, note].find(n => n.path === path) ?? null,
			getUniquePath: (path: string) => path
		},
		api: { file: { move: record('move'), copy: record('copy'), delete: record('delete') } },
		viewState: { tangent: { currentNode } }
	} as unknown as FakeFileWorkspace
	currentNode.set(current(workspace))
	return workspace
}
