import type { TreeNode } from 'common/trees'
import { Workspace, WorkspaceTreeNode } from '..'
import type { CommandContext, CommandOptions } from './Command'
import WorkspaceCommand from './WorkspaceCommand'
import { segment } from 'common/paths'
import scrollTo from 'app/utils/scrollto'
import { focusLeftSidebar, getLeftSidebarElement } from 'app/utils/selection'
import { itemIdClass } from 'app/views/FileTree/fileTree'
import Tag from '../Tag'
import type DirectoryView from '../directoryView'
import { SidebarMode } from 'common/SidebarState'
import { wait } from '@such-n-such/core'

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

export class CollapseSidebar extends WorkspaceCommand {
	execute(): void {
		const currentNode = this.workspace.viewState.tangent.currentNode.value
		let viewState : DirectoryView | null = null

		if (!currentNode) return
		else if (currentNode instanceof Tag) viewState = this.workspace.viewState.tagTreeView
		else viewState = this.workspace.viewState.directoryView

		viewState.openDirectories.value.forEach(it => viewState.toggleOpen(it))
	}

	getLabel() {
		return 'Collapse Sidebar'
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
		const currentTab = this.workspace.viewState.leftSidebar.currentTab
		const currentNode = this.workspace.viewState.tangent.currentNode.value

		if (!currentNode) return
		else if (currentNode instanceof Tag) {
			if (currentTab.value != 'tags') currentTab.update(t => 'tags')
			this.focusInTagTree(currentNode)
		}
		else {
			if (currentTab.value != 'files') currentTab.update(t => 'files')
			this.focusInFileTree(currentNode)
		}

		this.workspace.viewState.leftSidebar.mode.update(m => SidebarMode.pinned)
		wait(150).then(focusLeftSidebar)
	}

	focusInTagTree(currentTag: Tag) {
		const tagView = this.workspace.viewState.tagTreeView
		const segments = currentTag.names || [currentTag.name]
		const items = findHierarchy(tagView.root, segments)
		this.openAncestors(tagView, items.slice(0, -1))
		this.scrollToItem(items.at(-1))
	}

	focusInFileTree(currentNode: TreeNode) {
		const directoryView = this.workspace.viewState.directoryView
		const relPath = this.workspace.directoryStore.pathToRelativePath(currentNode.path)
		if (!relPath) return
		const segments = segment(relPath)
		const items = findHierarchy(directoryView.root, segments)
		this.openAncestors(directoryView, items.slice(0, -1))
		this.scrollToItem(items.at(-1))
	}

	openAncestors(view: DirectoryView, ancestors: WorkspaceTreeNode[]) {
		for (const folder of ancestors) { // only iterate on ancestors
			if (!view.isItemOpen(folder)) {
				view.toggleOpen(folder)
			}
		}
	}

	scrollToItem(item: WorkspaceTreeNode) {
		const container = getLeftSidebarElement().querySelector('.scroller') as HTMLElement
		const targetClass = '.' + itemIdClass(item)
		const target = container.querySelector(targetClass) as HTMLElement
		scrollTo({ container, target, modeY: 'center' })
	}

	getLabel() {
		return 'Reveal in Sidebar'
	}
}
