import type { WorkspaceTreeNode } from "app/model"
import type { TreeNode } from "common/trees"

export function itemIdClass(item: WorkspaceTreeNode) {
	return 'Item_' + item.localId
}

export function findHierarchy(node: TreeNode, names: string[]) {
	const path = []

	for (const name of names) {
		node = node?.children?.find(c => (c.name + (c.fileType == '.md' ? c.fileType : '')) === name)
		if (!node) break // just a safe guard
		path.push(node)
	}

	return path
}

