import type { QueryParseResult } from '@such-n-such/tangent-query-parser'
import type { Readable } from 'svelte/store'

import type { Point } from 'common/geometry'
import { pathToGraphId } from 'common/graph/buildGraph'
import { explainQueryErrors } from 'common/graph/explainQueryErrors'
import type { GraphGroup, OrphanMode } from 'common/graph/filterGraph'
import { highlightColorVariable } from 'common/highlightColors'
import type { GraphGroupDefinition } from 'common/settings/GraphLensSettings'
import type ZoomSetting from 'common/settings/ZoomSetting'
import { WritableStore } from 'common/stores'
import type GraphLayoutState from './GraphLayoutState'
import type Workspace from './Workspace'

/** How long typing in a scope or group query must pause before the queries run, in milliseconds */
const QUERY_DELAY = 400

/** Where a graph keeps what it shows, so that each can save it in its own place, or not at all */
export interface GraphViewOptions {
	/** Scales layout positions on screen */
	zoom: ZoomSetting
	/** The screen offset of the layout's origin, or null to fit the graph to the view */
	pan: WritableStore<Point>
	search: WritableStore<string>
	showTags: WritableStore<boolean>
	showUnresolved: WritableStore<boolean>
	orphans: WritableStore<OrphanMode>
	groups: WritableStore<GraphGroupDefinition[]>
	/** A query narrowing the notes shown, or empty */
	scope: WritableStore<string>
	/** The graph ids of the only notes to show: those in the lens's set */
	notes: Readable<Set<string>>
}

interface GraphQueries {
	scope: string
	definitions: GraphGroupDefinition[]
}

/** A query's matches as graph ids, or why it couldn't be run */
interface QueryMatches {
	ids: Set<string>
	error?: string
}

/** One graph being shown, as a Graph lens */
export default class GraphViewState {
	private readonly workspace: Workspace
	/** The graph and layout, shared with every other graph shown */
	readonly layoutState: GraphLayoutState
	readonly options: GraphViewOptions

	/**
	 * The notes the scope query matches, or null without a scope or when its query fails. Empty until
	 * the scope is first resolved, so the graph never shows notes outside it.
	 */
	readonly scopeIds = new WritableStore<Set<string>>(null)
	/** Why the scope query couldn't be used, shown with the filter controls */
	readonly scopeError = new WritableStore<string>(null)
	/** The groups whose queries could be run */
	readonly groups = new WritableStore<GraphGroup[]>([])
	/** Why each group's query couldn't be used, by the group's index, or null where it could */
	readonly groupErrors = new WritableStore<string[]>([])
	/** Whether the Graph Filters panel is open, so that Search Graph can open and close it */
	readonly filtersOpen = new WritableStore(false)
	/** Which search match is selected, from 0, or -1 for none, and how many there are */
	readonly searchPosition = new WritableStore<{ index: number, count: number }>(null)

	/** The scope and group queries to keep resolved, while the graph is shown */
	private queries: GraphQueries = null
	private queryRun = 0
	private queryTimeout: ReturnType<typeof setTimeout> = null
	private queriesResolved = false
	private readonly unsubscribes: (() => void)[]
	private searchStepper: (direction: 1 | -1) => void = null

	constructor(workspace: Workspace, layoutState: GraphLayoutState, options: GraphViewOptions) {
		this.workspace = workspace
		this.layoutState = layoutState
		this.options = options

		this.unsubscribes = [
			// The notes the queries match can change whenever the graph does
			layoutState.graph.subscribe(() => {
				if (this.queries) this.runQueries()
			}),
			// Every note may have moved, so show the whole new layout
			layoutState.reorganizing.subscribe(reorganizing => {
				if (reorganizing) this.fit()
			})
		]
	}

	dispose() {
		this.stopQueries()
		this.unsubscribes.forEach(unsubscribe => unsubscribe())
	}

	/** Zooms and pans so that everything shown is in view, now or once the graph is next shown */
	fit() {
		this.options.pan.set(null)
	}

	/**
	 * Resolves the scope and group queries into `scopeIds`, `groups` and their errors, and keeps them
	 * resolved as the graph changes, until `stopQueries()`. Changes wait for typing to pause, but the
	 * first run doesn't, so the graph isn't held back.
	 */
	resolveQueries(scope: string, definitions: GraphGroupDefinition[]) {
		this.queries = { scope: scope.trim(), definitions }
		if (!this.queriesResolved && this.queries.scope && !this.scopeIds.value) this.scopeIds.set(new Set())
		this.runQueries()
	}

	stopQueries() {
		if (this.queryTimeout) clearTimeout(this.queryTimeout)
		this.queryTimeout = null
		this.queries = null
	}

	private runQueries() {
		if (this.queryTimeout) clearTimeout(this.queryTimeout)
		const queries = this.queries
		const run = ++this.queryRun
		const resolve = () => this.applyQueries(queries, run)
		if (this.queriesResolved) {
			this.queryTimeout = setTimeout(resolve, QUERY_DELAY)
		}
		else {
			resolve()
		}
	}

	/** Runs the queries and shows their results, unless a newer run has started by then */
	private async applyQueries({ scope, definitions }: GraphQueries, run: number) {
		this.queryTimeout = null
		const scopeMatches = scope ? await this.resolveQuery(scope) : null
		const { groups, errors } = await this.resolveGroups(definitions)
		if (run !== this.queryRun) return

		this.queriesResolved = true
		this.scopeIds.set(scopeMatches?.ids ?? null)
		this.scopeError.set(scopeMatches?.error ?? null)
		this.groups.set(groups)
		this.groupErrors.set(errors)
	}

	private async resolveGroups(definitions: GraphGroupDefinition[]) {
		const groups: GraphGroup[] = []
		const errors: string[] = []
		for (const { query, color: colorName } of definitions) {
			const color = highlightColorVariable(colorName)
			const matches = query.trim() && color ? await this.resolveQuery(query) : null
			if (matches?.ids) groups.push({ members: matches.ids, color })
			errors.push(matches?.error ?? null)
		}
		return { groups, errors }
	}

	private async resolveQuery(query: string): Promise<QueryMatches> {
		const result = await this.workspace.api.query.resultsForQuery(query)
		if (!result) return { ids: null, error: 'The query could not be run.' }
		// Syntax errors are reported on the parsed query rather than the result
		const errors = result.errors?.length ? result.errors : (result.query as QueryParseResult)?.errors
		if (errors?.length) {
			return { ids: null, error: explainQueryErrors(query, errors) }
		}
		const root = this.workspace.directoryStore.files.path
		return {
			ids: new Set((result.items ?? []).map(item => pathToGraphId(root, item.path)).filter(id => id))
		}
	}

	/** Goes to the next (1) or previous (-1) search match in the shown graph, e.g. on Enter in the search field */
	stepSearch(direction: 1 | -1) {
		this.searchStepper?.(direction)
	}

	/**
	 * Lets the shown graph handle `stepSearch()`
	 * @returns A function that stops it
	 */
	onSearchStep(stepper: (direction: 1 | -1) => void) {
		this.searchStepper = stepper
		return () => {
			if (this.searchStepper === stepper) this.searchStepper = null
		}
	}
}
