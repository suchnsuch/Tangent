import type { TreeNode } from 'common/trees'
import { Workspace } from '..'
import type { CommandContext, CommandOptions } from './Command'
import WorkspaceCommand from './WorkspaceCommand'
import { segment } from 'common/paths'
import scrollTo from 'app/utils/scrollto'
import { getLeftSidebarElement } from 'app/utils/selection'

export interface SidebarCommandContext extends CommandContext {
	currentItem: TreeNode
	setRenameTarget(node: TreeNode)
}

export class SidebarCommand extends WorkspaceCommand {

	constructor(workspace: Workspace, options: CommandOptions) {
		super(workspace, { group: 'Sidebar', ...options })
	}

	getPaletteActions() {
		return null
	}
}

export class RenameSidebarItem extends SidebarCommand {
	execute(context?: SidebarCommandContext) {
		if (!context) return
		context.setRenameTarget(context.currentItem)
	}

	getLabel(context?: CommandContext) {
		return 'Rename Sidebar Item'
	}
}

export class DeleteSidebarItem extends SidebarCommand {
	execute(context?: SidebarCommandContext): void {
		if (!context?.currentItem) {
			console.error('No current item in context', context)
			return
		}

		if (context.initiatingEvent.target instanceof HTMLElement) {
			const previous = context.initiatingEvent.target.previousElementSibling
			if (previous instanceof HTMLElement) {
				previous.focus()
			}
		}
		else if (context.initiatingEvent.target instanceof HTMLElement) {
			const next = context.initiatingEvent.target.nextElementSibling
			if (next instanceof HTMLElement) {
				next.focus()
			}
		}

		this.workspace.commands.deleteNode.execute({
			target: context.currentItem
		})
	}

	getLabel(context?: CommandContext) {
		return 'Delete Sidebar Item'
	}
}

function findHierarchy(node: TreeNode, names: string[]) {
  const path = []

  for (const name of names) {
      node = node?.children?.find(c => (c.name + (c.fileType == 'folder' ? '' : c.fileType)) === name)
      if (!node) break // just a safe guard
      path.push(node)
  }
  
  return path
}

export class FocusSidebarItem extends WorkspaceCommand {
	execute(): void {
		this.workspace.viewState.leftSidebar.currentTab.set('files')
		setTimeout(() => this.focusToItem(), 100) // in case the sidebar was in `tag view` mode
	}

	focusToItem() {
		const currentNode = this.workspace.viewState.tangent.currentNode.value
		if (!currentNode) return
		const directoryView = this.workspace.viewState.directoryView
		const relPath = this.workspace.directoryStore.pathToRelativePath(currentNode.path)
		if (!relPath) return
		const segments = segment(relPath)
		const items = findHierarchy(directoryView.root, segments)
		if (!items) return
		for (const folder of items.slice(0, -1)) { // only iterate on ancestors
			if (!directoryView.isItemOpen(folder)){
				directoryView.toggleOpen(folder)
			}
		}

		const itemIdClass = (item) => 'Item_' + item.localId // logic stolen from `FileTree.svelte`
		const container = getLeftSidebarElement().querySelector('.scroller') as HTMLElement
		const targetClass = '.' + itemIdClass(items.at(-1))
		const target = container.querySelector(targetClass) as HTMLElement
		scrollTo({container, target, modeY: 'center'})
	}

	getLabel() {
		return 'Focus Sidebar Item'
	}
}
