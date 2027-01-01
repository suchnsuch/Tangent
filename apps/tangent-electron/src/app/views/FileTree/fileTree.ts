import type { WorkspaceTreeNode } from "app/model"

export function itemIdClass(item: WorkspaceTreeNode) {
	return 'Item_' + item.localId
}