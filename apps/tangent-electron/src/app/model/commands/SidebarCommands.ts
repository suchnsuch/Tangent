import type { TreeNode } from 'common/trees'
import { Workspace, WorkspaceTreeNode } from '..'
import type { CommandContext, CommandOptions } from './Command'
import WorkspaceCommand from './WorkspaceCommand'
import { segment } from 'common/paths'
import scrollTo from 'app/utils/scrollto'
import { getLeftSidebarElement } from 'app/utils/selection'
import { itemIdClass } from 'app/views/FileTree/fileTree'
import type Tag from '../Tag'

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
		node = node?.children?.find(c => (c.name + (c.fileType == '.md' ? c.fileType : '')) === name)
		if (!node) break // just a safe guard
		path.push(node)
	}
	
	return path
}

export class FocusSidebarItem extends WorkspaceCommand {
	execute(): void {
		const currentTab = this.workspace.viewState.leftSidebar.currentTab.value
		if (currentTab == 'tags') {
			this.focusTags()
		}
		else if (currentTab == 'files') {
			this.focusFiles()
		}
	}

	focusTags() {
		const tagView = this.workspace.viewState.tagTreeView
		const currentTag = this.workspace.viewState.tangent.currentNode.value as Tag
		if (!currentTag) return
		const segments = currentTag.names || [currentTag.name]

		const items = findHierarchy(tagView.root, segments)
		for (const item of items.slice(0, -1)) { // only iterate on ancestors
			if (!tagView.isItemOpen(item)) {
				tagView.toggleOpen(item)
			}
		}

		this.scrollToItem(items.at(-1))
	}

	focusFiles() {
		const currentNode = this.workspace.viewState.tangent.currentNode.value
		if (!currentNode) return
		const directoryView = this.workspace.viewState.directoryView
		const relPath = this.workspace.directoryStore.pathToRelativePath(currentNode.path)
		if (!relPath) return
		const segments = segment(relPath)
		const items = findHierarchy(directoryView.root, segments)
		for (const folder of items.slice(0, -1)) { // only iterate on ancestors
			if (!directoryView.isItemOpen(folder)) {
				directoryView.toggleOpen(folder)
			}
		}

		this.scrollToItem(items.at(-1))
	}

	scrollToItem(item: WorkspaceTreeNode){
		const container = getLeftSidebarElement().querySelector('.scroller') as HTMLElement
		const targetClass = '.' + itemIdClass(item)
		const target = container.querySelector(targetClass) as HTMLElement
		scrollTo({ container, target, modeY: 'center' })

	}

	getLabel() {
		return 'Reveal in Sidebar'
	}
}
