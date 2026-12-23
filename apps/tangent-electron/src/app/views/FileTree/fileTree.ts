import type { WorkspaceTreeNode } from "app/model"
import type { TreeNode } from "common/trees"

export function itemIdClass(item: WorkspaceTreeNode) {
	return 'Item_' + item.localId
}

export function findHierarchy(root: TreeNode, path: string[]) {
	const hierarchy = []
	let node = root
	for (const name of path) {
		node = node?.children?.find(c => (c.name + (c.fileType == '.md' ? c.fileType : '')) === name)
		if (!node) break // just a safe guard
		hierarchy.push(node)
	}

	return hierarchy
}

