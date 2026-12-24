import { FocusLevel } from 'common/dataTypes/TangentInfo'
import type Workspace from '../Workspace'
import Command, { type CommandContext } from './Command'
import CommandAction from './CommandAction'
import ChangeCurrentFileCommand from './ChangeCurrentFile'
import CloseFileCommand from './CloseFile'
import CreateNewFileCommand from './CreateNewFile'
import CreateNewFolderCommand from './CreateNewFolder'
import ShowCommandPaletteCommand from './ShowCommandPalette'
import ToggleSidebarCommand from './ToggleSidebar'
import ShowInFileBrowserCommand from './ShowInFileBrowser'
import type WorkspaceCommand from './WorkspaceCommand'
import MoveFileCommand from './MoveFileCommand'
import DeleteNodeCommand from './DeleteNode'
import SetFocusLevelCommand from './SetFocusLevel'
import UpdateGraphCommand from './UpdateGraph'
import FitGraphCommand from './FitGraph'
import ReorganizeGraphCommand from './ReorganizeGraph'
import SearchGraphCommand from './SearchGraph'
import ToggleFocusModeCommand from './ToggleFocusMode'
import OpenPreferencesCommand from './OpenPreferences'
import OpenLogsCommand from './OpenLogs'
import OpenWorkspaceCommand from './OpenWorkspace'
import ShowWorkspaceCommand from './ShowWorkspace'
import ZoomCommand from './Zoom'
import SaveCurrentFileCommand from './SaveCurrentFile'
import { FloatWindowCommand, FullscreenWindowCommand } from './WindowCommands'
import NoteKeyboardProxyCommand from './NoteKeyboardProxy'
import OpenChangelogCommand from './OpenChangelog'
import OpenQueryPaneCommand from './OpenQueryPane'
import { RemoveEverythingButNodeFromMapCommand, RemoveEverythingButThreadFromMapCommand, RemoveNodeAndChildrenFromMapCommand, RemoveNodeFromMapCommand } from './RemoveFromMap'
import MergeWithPreviousSessionCommand from './MergeWithPreviousSession'
import { CreateNewSessionCommand, CreateNewSessionFromThreadCommand } from './CreateNewSession'
import ArchivePreviousSessionsCommand from './ArchivePreviousSessions'
import ShiftThreadHistoryCommand from './ShiftThreadHistory'
import ShowAllChildMapNodesCommand from './ShowAllChildMapNodes'
import ShowPreviousSessionCommand from './ShowPreviousSession'
import DuplicateNodeCommand from './DuplicateNode'
import { CollapseAllSectionsCommand, CollapseCurrentSectionCommand } from './CollapseSectionCommands'
import { InlineFormatCommand, NoteLinePrefixCommand, SearchNoteCommand, ShiftNoteGroupCommand, ToggleMDLinkCommand as ToggleMarkdownLinkCommand, ToggleWikiLinkCommand } from './NoteFormattingCommands'
import { isMac } from 'common/platform'
import { NativeCommand } from './NativeCommand'
import { OpenDocumentationCommand } from './OpenDocumentation'
import { DeleteSidebarItem, FocusSidebarItem, RenameSidebarItem } from './SidebarCommands'
import { CopyFileToClipboardCommand, UpdateFileFromClipboardCommand } from './CopyFileToClipboard'
import { OpenDetailsCommand } from './DetailCommands'
import { OpenPaneSettingsCommand } from './PaneSettingsCommands'
import { CopyAbsolutePathCommand, CopyRelativePathCommand } from './CopyPath'
import { ToggleCheckboxCommand } from './ToggleCheckboxCommand.ts'
import { toTitleCase } from 'common/stringUtils'
import { highlightEmojiToClassDescriptor } from 'common/markdownModel/formatting'
export { Command, CommandAction, type WorkspaceCommand, type CommandContext }

type LiteralCommands = ReturnType<typeof createAllCommands>
type GenericCommands = {
	[key: string]: WorkspaceCommand
}

export type WorkspaceCommands = LiteralCommands & GenericCommands

function createAllCommands(workspace: Workspace) {
	function massageKind(kind: string) {
		if (kind === 'circle') return 'round'
		return kind
	}

	function toggleColorfulHighlightGenerator(marker: string) {
		const descriptor = highlightEmojiToClassDescriptor(marker) ?? ''
		const [color, kind] = descriptor.split(' ')
		const massagedKind = massageKind(kind)
		return new InlineFormatCommand(workspace, {
			label: toTitleCase(`${marker} ${massagedKind} ${color} Highlight`),
			tooltip: `Toggle whether the selected text has a ${massagedKind} ${color} highlight.`,
			formattingCharacters: () => marker,
			attributePredicate: attr => attr?.highlight === descriptor || null
		})
	}

	return {

		openWorkspace: new OpenWorkspaceCommand(workspace),
		showWorkspace: new ShowWorkspaceCommand(workspace),

		toggleLeftSidebar: new ToggleSidebarCommand(workspace),
		openPreferences: new OpenPreferencesCommand(workspace),
		openDocumenation: new OpenDocumentationCommand(workspace),

		createNewFile: new CreateNewFileCommand(workspace),
		createNewNoteFromRule: new ShowCommandPaletteCommand(workspace, {
			name: 'Create New Note From Rule',
			prefix: '> Create ',
			tooltip: 'Creates a new note using a define Note Creation Rule',
			shortcut: 'Mod+Shift+N'
		}),
		createNewFolder: new CreateNewFolderCommand(workspace),

		undo: new NativeCommand(workspace, {
			role: 'undo', label: 'Undo', tooltip: 'Undo the last action.',
			shortcut: 'Mod+Z'
		}),
		redo: new NativeCommand(workspace, {
			role: 'redo', label: 'Redo', tooltip: 'Redo the last undone action.',
			shortcut: isMac ? 'Mod+Shift+Z' : 'Mod+Y'
		}),
		cut: new NativeCommand(workspace, {
			role: 'cut', label: 'Cut', tooltip: 'Remove the selected content and place it in the system clipboard.',
			shortcut: 'Mod+X'
		}),
		copy: new NativeCommand(workspace, {
			role: 'copy', label: 'Copy', tooltip: 'Place the selected content in the system clipboard.',
			shortcut: 'Mod+C'
		}),
		paste: new NativeCommand(workspace, {
			role: 'paste', label: 'Paste', tooltip: 'Insert content from the system clipboard.',
			shortcut: 'Mod+V'
		}),
		pasteAndMatchStyle: new NativeCommand(workspace, {
			role: 'pasteAndMatchStyle', label: 'Paste Without Formatting', tooltip: 'Insert plain text content from the system clipboard.',
			shortcut: 'Mod+Shift+V'
		}),
		selectAll: new NativeCommand(workspace, {
			role: 'selectAll', label: 'Select All', tooltip: 'Selects all content in the current scole.',
			shortcut: 'Mod+A'
		}),

		openQueryPane: new OpenQueryPaneCommand(workspace),

		goTo: new ShowCommandPaletteCommand(workspace, { shortcut: 'Mod+O' }),
		openInFileBrowser: new ShowInFileBrowserCommand(workspace),
		
		do: new ShowCommandPaletteCommand(workspace, { shortcut: 'Mod+P', prefix: '> ' }),
		search: new ShowCommandPaletteCommand(workspace, { shortcut: 'Mod+Shift+F', prefix: '? '}),

		closeCurrentFile: new CloseFileCommand(workspace, { mode: 'current', shortcut: 'Mod+W' }),
		closeOtherFiles: new CloseFileCommand(workspace, { mode: 'others', shortcut: 'Mod+Shift+W'}),
		closeLeftFiles: new CloseFileCommand(workspace, { mode: 'left' }),
		closeRightFiles: new CloseFileCommand(workspace, { mode: 'right' }),

		saveCurrentFile: new SaveCurrentFileCommand(workspace),

		moveToLeftFile: new ChangeCurrentFileCommand(workspace, { mode: 'left', shortcut: 'Mod+Alt+Left' }),
		moveToRightFile: new ChangeCurrentFileCommand(workspace, { mode: 'right', shortcut: 'Mod+Alt+Right' }),

		moveFile: new MoveFileCommand(workspace),
		duplicateNode: new DuplicateNodeCommand(workspace),
		deleteNode: new DeleteNodeCommand(workspace),

		copyAbsolutePath: new CopyAbsolutePathCommand(workspace, { shortcut: 'Mod+Shift+C' }),
		copyRealtivePath: new CopyRelativePathCommand(workspace, { shortcut: 'Mod+Alt+C' }),
		copyFileToClipboard: new CopyFileToClipboardCommand(workspace),
		updateFileFromClipboard: new UpdateFileFromClipboardCommand(workspace),

		setFocusLevel: new SetFocusLevelCommand(workspace, null, true),
		setMapFocusLevel: new SetFocusLevelCommand(workspace, {
			targetFocusLevel: FocusLevel.Map,
			toggle: true,
			shortcut: 'Mod+G'
		}),
		setGraphFocusLevel: new SetFocusLevelCommand(workspace, {
			targetFocusLevel: FocusLevel.Graph,
			toggle: true,
			shortcut: 'Mod+Shift+G'
		}),
		updateGraph: new UpdateGraphCommand(workspace, { shortcut: 'Mod+Shift+U' }),
		fitGraph: new FitGraphCommand(workspace),
		reorganizeGraph: new ReorganizeGraphCommand(workspace),
		// Shares Mod+F with Search Note, which only runs in a note
		searchGraph: new SearchGraphCommand(workspace, { shortcut: 'Mod+F' }),
		setThreadFocusLevel: new SetFocusLevelCommand(workspace, {
			targetFocusLevel: FocusLevel.Thread
		}),
		setFileFocusLevel: new SetFocusLevelCommand(workspace, {
			targetFocusLevel: FocusLevel.File
		}),
		setTypewriterFocusLevel: new SetFocusLevelCommand(workspace, {
			targetFocusLevel: FocusLevel.Typewriter
		}),
		setParagraphFocusLevel: new SetFocusLevelCommand(workspace, {
			targetFocusLevel: FocusLevel.Paragraph
		}),
		setLineFocusLevel: new SetFocusLevelCommand(workspace, {
			targetFocusLevel: FocusLevel.Line
		}),
		setSentenceFocusLevel: new SetFocusLevelCommand(workspace, {
			targetFocusLevel: FocusLevel.Sentence
		}),
		toggleFocusMode: new ToggleFocusModeCommand(workspace),

		shiftHistoryBack: new ShiftThreadHistoryCommand(workspace, {
			direction: -1,
			shortcut: 'Mod+Shift+['
		}),
		shiftHistoryForward: new ShiftThreadHistoryCommand(workspace, {
			direction: 1,
			shortcut: 'Mod+Shift+]'
		}),

		zoomIn: new ZoomCommand(workspace, {
			direction: 1,
			shortcut: 'Mod+Shift+='
		}),
		zoomOut: new ZoomCommand(workspace, {
			direction: -1,
			shortcut: 'Mod+Shift+-'
		}),
		resetZoom: new ZoomCommand(workspace, {
			direction: 'reset',
			shortcut: 'Mod+Shift+0'
		}),

		floatWindow: new FloatWindowCommand(workspace),
		fullscreenWindow: new FullscreenWindowCommand(workspace, {
			shortcut: 'F11'
		}),

		openLogs: new OpenLogsCommand(workspace),
		openChangelog: new OpenChangelogCommand(workspace),


		// Sidebar
		renameSidebarItem: new RenameSidebarItem(workspace, {
			shortcut: isMac ? 'Mod+R' : 'F2'
		}),
		deleteSidebarItem: new DeleteSidebarItem(workspace, { shortcut: 'Mod+Backspace' }),
		focusSidebarItem: new FocusSidebarItem(workspace, { shortcut: 'Mod+J' }),


		// Maps
		showAllChildMapNodes: new ShowAllChildMapNodesCommand(workspace),

		removeNodeFromMap: new RemoveNodeFromMapCommand(workspace),
		removeNodeAndChildrenFromMap: new RemoveNodeAndChildrenFromMapCommand(workspace),
		removeEverythingButNodeFromMap: new RemoveEverythingButNodeFromMapCommand(workspace),
		removeEverythingButThreadFromMap: new RemoveEverythingButThreadFromMapCommand(workspace),
		
		mergeWithPreviousSession: new MergeWithPreviousSessionCommand(workspace),
		createNewSession: new CreateNewSessionCommand(workspace),
		createNewSessionFromThread: new CreateNewSessionFromThreadCommand(workspace),
		archivePreviousSessions: new ArchivePreviousSessionsCommand(workspace),
		showPreviousSession: new ShowPreviousSessionCommand(workspace),


		// Panes & Details
		openPaneSettings: new OpenPaneSettingsCommand(workspace, {
			group: 'Pane',
			shortcut: 'Mod+Alt+Up',
			mode: 'toggle'
		}),
		closePaneSettings: new OpenPaneSettingsCommand(workspace, {
			group: 'Pane Settings',
			shortcut: 'Mod+Alt+Down',
			mode: false
		}),

		openDetails: new OpenDetailsCommand(workspace, {
			group: 'Pane',
			shortcut: 'Mod+Alt+Down',
			mode: 'toggle' // When possible, having the same command close a panel it just opened is preferable
		}),
		closeDetails: new OpenDetailsCommand(workspace, {
			group: 'Details',
			shortcuts: ['Escape', 'Mod+Alt+Up'],
			mode: false
		}),


		// Notes
		SearchNoteCommand: new SearchNoteCommand(workspace, {
			shortcut: 'Mod+F'
		}),
		toggleBold: new InlineFormatCommand(workspace, {
			label: 'Bold',
			tooltip: 'Toggles whether the selected text is bold.',
			shortcut: 'Mod+B',
			formattingCharacters: () => workspace.settings?.boldCharacters.value ?? '**',
			attributePredicate: attr => attr?.bold
		}),
		toggleItalics: new InlineFormatCommand(workspace, {
			label: 'Italics',
			tooltip: 'Toggles whether the selected text is italic.',
			shortcut: 'Mod+I',
			formattingCharacters: () => workspace.settings?.italicsCharacters.value ?? '_',
			attributePredicate: attr => attr?.italic
		}),
		toggleHighlight: new InlineFormatCommand(workspace, {
			label: 'Highlight',
			tooltip: 'Toggles whether the selected text is highlighted.',
			shortcut: 'Mod+=',
			formattingCharacters: () => '==',
			attributePredicate: attr => attr?.highlight
		}),
		toggleCircleGrayHighlight: toggleColorfulHighlightGenerator('⚪'),
		toggleSquareGrayHighlight: toggleColorfulHighlightGenerator('⬜'),
		toggleCircleYellowHighlight: toggleColorfulHighlightGenerator('🟡'),
		toggleSquareYellowHighlight: toggleColorfulHighlightGenerator('🟨'),
		toggleCircleRedHighlight: toggleColorfulHighlightGenerator('🔴'),
		toggleSquareRedHighlight: toggleColorfulHighlightGenerator('🟥'),
		toggleCircleOrangeHighlight: toggleColorfulHighlightGenerator('🟠'),
		toggleSquareOrangeHighlight: toggleColorfulHighlightGenerator('🟧'),
		toggleCircleGreenHighlight: toggleColorfulHighlightGenerator('🟢'),
		toggleSquareGreenHighlight: toggleColorfulHighlightGenerator('🟩'),
		toggleCircleBlueHighlight: toggleColorfulHighlightGenerator('🔵'),
		toggleSquareBlueHighlight: toggleColorfulHighlightGenerator('🟦'),
		toggleCirclePurpleHighlight: toggleColorfulHighlightGenerator('🟣'),
		toggleSquarePurpleHighlight: toggleColorfulHighlightGenerator('🟪'),
		
		toggleInlineCode: new InlineFormatCommand(workspace, {
			label: 'Inline Code',
			tooltip: 'Toggles whether the selected text is rendered as code.',
			shortcut: 'Mod+\\',
			formattingCharacters: () => '`',
			attributePredicate: attr => attr?.inline_code
		}),
		toggleWikiLink: new ToggleWikiLinkCommand(workspace, {
			shortcut: 'Mod+Alt+K',
			mode: 'name'
		}),
		toggleWikiLinkDisplay: new ToggleWikiLinkCommand(workspace, {
			shortcut: 'Mod+Alt+Shift+K',
			mode: 'display'
		}),
		toggleMDLink: new ToggleMarkdownLinkCommand(workspace, {
			shortcut: 'Mod+K'
		}),
		toggleCheckbox: new ToggleCheckboxCommand(workspace),

		setHeader1: new NoteLinePrefixCommand(workspace, {
			shortcut: 'Mod+1',
			label: 'Header 1',
			tooltip: 'Changes the currently selected line(s) to a 1st level header.',
			prefix: '# '
		}),
		setHeader2: new NoteLinePrefixCommand(workspace, {
			shortcut: 'Mod+2',
			label: 'Header 2',
			tooltip: 'Changes the currently selected line(s) to a 2nd level header.',
			prefix: '## '
		}),
		setHeader3: new NoteLinePrefixCommand(workspace, {
			shortcut: 'Mod+3',
			label: 'Header 3',
			tooltip: 'Changes the currently selected line(s) to a 3rd level header.',
			prefix: '### '
		}),
		setHeader4: new NoteLinePrefixCommand(workspace, {
			shortcut: 'Mod+4',
			label: 'Header 4',
			tooltip: 'Changes the currently selected line(s) to a 4th level header.',
			prefix: '#### '
		}),
		setHeader5: new NoteLinePrefixCommand(workspace, {
			shortcut: 'Mod+5',
			label: 'Header 5',
			tooltip: 'Changes the currently selected line(s) to a 5th level header.',
			prefix: '##### '
		}),
		setHeader6: new NoteLinePrefixCommand(workspace, {
			shortcut: 'Mod+6',
			label: 'Header 6',
			tooltip: 'Changes the currently selected line(s) to a 6th level header.',
			prefix: '###### '
		}),

		setParagraph: new NoteLinePrefixCommand(workspace, {
			shortcut: 'Mod+0',
			label: 'Paragraph',
			tooltip: 'Changes the currently selected line(s) to be paragraphs.',
			prefix: ''
		}),

		shiftLinesUp: new ShiftNoteGroupCommand(workspace, {
			mode: 'lines',
			direction: -1,
			shortcut: 'Alt+Up'
		}),
		shiftLinesDown: new ShiftNoteGroupCommand(workspace, {
			mode: 'lines',
			direction: 1,
			shortcut: 'Alt+Down'
		}),
		shiftGroupUp: new ShiftNoteGroupCommand(workspace, {
			mode: 'section',
			direction: -1,
			shortcut: isMac ? 'Ctrl+Alt+Up' : 'Alt+Shift+Up'
		}),
		shiftGroupDown: new ShiftNoteGroupCommand(workspace, {
			mode: 'section',
			direction: 1,
			shortcut: isMac ? 'Ctrl+Alt+Down' : 'Alt+Shift+Down'
		}),

		collapseCurrentSection: new CollapseCurrentSectionCommand(workspace, {
			shortcut: 'Mod+Alt+Enter'
		}),
		collapseAllSections: new CollapseAllSectionsCommand(workspace, {
			scope: 'all',
			mode: 'collapse',
			shortcut: 'Mod+Alt+Shift+,'
		}),
		expandAllSections: new CollapseAllSectionsCommand(workspace, {
			scope: 'all',
			mode: 'expand',
			shortcut: 'Mod+Alt+Shift+.'
		}),
		collapseSmallestSections: new CollapseAllSectionsCommand(workspace, {
			scope: 'edge',
			mode: 'collapse',
			shortcut: 'Mod+Alt+,'
		}),
		expandLargestSections: new CollapseAllSectionsCommand(workspace, {
			scope: 'edge',
			mode: 'expand',
			shortcut: 'Mod+Alt+.'
		}),
	}
}

export default function workspaceCommands(workspace: Workspace): WorkspaceCommands {
	const commands = createAllCommands(workspace) as WorkspaceCommands

	// Give all of the commands their id
	for (const key of Object.keys(commands)) {
		commands[key].id = key
	}

	return commands
}
