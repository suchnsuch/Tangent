import { filterIterator, mapIterator } from '@such-n-such/core'
import { type Clause, type ClauseGroup, ClauseType, ClauseMod, isGroup, parseQueryText, type PartialClauseReference, type Query, type QueryError, type PartialClauseType, TodoQueryState, tagContainsTag, ClauseGroupMod } from '@such-n-such/tangent-query-parser'
import QueryInfo, { queryFileType } from 'common/dataTypes/QueryInfo'
import { DirectoryStore, type TreeNode, TreePredicateResult, validatePath } from 'common/trees'
import { getExtensionRegex, getFileTypeRegex, imageFileExtensions, noteExtensionMatch, noteFileExtensions } from 'common/fileExtensions'
import { addPreviewToReference, type Annotation, areNodesOrReferencesEquivalent, cleanReference, createReference, getNode, getNodeFromReference, isNode, isReference, isSubReference, type Range, type TreeNodeOrReference, type TreeNodeReference } from 'common/nodeReferences'
import type { ObjectStore } from 'common/stores'
import { IndexData, StructureType, type HeaderInfo, type TodoState } from './indexTypes'
import { getTextAnnotations } from './queryAnnotations'
import type { QueryResult } from './queryResults'
import { getTagPath, isTagTreeNode } from './TagNode'

export interface QuerySolverInterop {
	directory: DirectoryStore
	getFileContents(path: string): Promise<string>
	getFileData<T extends ObjectStore>(node: TreeNode): Promise<T>

	log: {
		log: (...any) => void
		warn: (...any) => void
		error: (...any) => void
	}
	
	noteFileExtensions: string[]
}

type SolverReference = TreeNodeReference & {
	/** If present, this reference will be extended to this mark at the end */
	extendedEnd?: number
}

function isSolverReference(ref: TreeNodeReference | SolverReference): ref is SolverReference {
	return 'extendedEnd' in ref
}

type ReferenceIterator = (handler: (item: TreeNodeOrReference, mod?: ClauseMod) => boolean) => boolean

const textReadableMatch = getExtensionRegex([
	...noteFileExtensions
])

function isTextReadable(item: TreeNodeOrReference): boolean {
	return item.path.match(textReadableMatch) != null
}


function newSet() { return new Set<TreeNodeOrReference>() }
const emptySet = newSet()

const fullRange = { start: 0, end: -1 }

function printClause(clause: Clause) {
	let result = '( ' + clause.type + ' '

	if ('text' in clause) {
		result += '"' + clause.text + '"'
	}
	else if ('regex' in clause) {
		result += '/' + clause.regex.source + '/' + clause.regex.flags
	}
	else if ('reference' in clause) {
		result += '[[' + clause.reference + ']]'
	}

	return result + ' )'
}

function addAllToSet<T>(set: Set<T>, items: Iterable<T>) {
	for (const i of items) {
		set.add(i)
	}
}

function allValidNodes(directory: DirectoryStore) {
	return directory.allContents(n => {
		if (n.name.startsWith('.')) return TreePredicateResult.Ignore
		return TreePredicateResult.Include
	})
}

function doTodoStatesMatch(state: TodoState, query: TodoQueryState): boolean {
	switch (query) {
		case TodoQueryState.Any:
			return true
		case TodoQueryState.Open:
			return state === 'open'
		case TodoQueryState.Complete:
			return state === 'checked'
		case TodoQueryState.Canceled:
			return state === 'canceled'
		case TodoQueryState.Closed:
			return state === 'checked' || state === 'canceled'
		default:
			return false
	}
}

function rangeContainsRange(container: Range, contained: Range): boolean {
	return container.start <= contained.start
		&& (container.end === -1 // Everything
			|| container.end >= contained.end)
}

/**
 * Filters a TNoR iterator based on a predicate.
 * Provides intelligent conversion of TreeNodes to References by returning annotations
 */
function* queryFilter(iterator: Iterable<TreeNodeOrReference>, predicate: (item: TreeNodeOrReference) => (boolean | TreeNodeOrReference | Annotation[])): Generator<TreeNodeOrReference> {
	for (const item of iterator) {
		const itemIsReference = isReference(item)
		const result = predicate(item)
		if (result === true) {
			yield item
		}
		else if (result === false) {
			continue // False means filtered out
		}
		else if (Array.isArray(result)) {
			// Non-empty Annotations indicate success; else filtered out
			// TODO: Convert to a model where we don't need to allocate an empty array for every failed item
			if (result.length > 0) {
				if (itemIsReference) {
					if (item.annotations) {
						// Append annotations
						item.annotations.push(...result)
					}
					else {
						// Set annotations
						item.annotations = result
					}
					yield item
				}
				if (!itemIsReference) {
					// Convert to reference with annotations
					yield createReference(item, true, { annotations: result })
				}
			}
		}
		else if (result) {
			// A non-null TreeNodeOrReference is a success
			yield result
		}
	}
}

export async function solveQuery(query: Query, interop: QuerySolverInterop): Promise<QueryResult> {
	const { directory, getFileContents, getFileData, noteFileExtensions, log } = interop

	const forms = query.forms

	const errors: QueryError[] = []

	let extensions = new Set<string>()
	let targetsSections = false
	for (const form of forms) {
		switch (form) {
			case 'Sets':
				extensions.add('folder')
				extensions.add('.tangentquery')
				break
			case 'Folders':
				extensions.add('folder')
				break
			case 'Queries':
				extensions.add('.tangentquery')
				break
			case 'Files':
				addAllToSet(extensions, noteFileExtensions)
				addAllToSet(extensions, imageFileExtensions)
				break
			case 'Sections':
				targetsSections = true
				break
			case 'Notes':
				addAllToSet(extensions, noteFileExtensions)
				break
			case 'Images':
				addAllToSet(extensions, imageFileExtensions)
				break
		}
	}

	const validFileTypeMatcher = getFileTypeRegex([...extensions.values()])

	function getHeaderEndFromNextStart(nextHeader: HeaderInfo) {
		if (!nextHeader) return -1
		return nextHeader.start - 1 // Offset to jump the newline
	}

	const baseSet = newSet()
	for (const node of allValidNodes(directory)) {
		if (node.fileType.match(validFileTypeMatcher)) {
			baseSet.add(node)
		}
		if (targetsSections && node.fileType.match(noteExtensionMatch) && node.meta?.structure) {
			const structure = node.meta.structure
			const headerList: HeaderInfo[] = []

			// Iterate backwards so that the next/closing sections are always known
			for (let i = structure.length - 1; i >= 0; i--) {
				const item = structure[i]
				if (item.type !== StructureType.Header) continue

				const nextHeader = headerList.at(-1)
				const closingHeader = headerList.findLast(h => h.level <= item.level)

				const ref: SolverReference = {
					path: node.path,
					title: item.text,
					start: item.start,
					type: StructureType.Header,
					// The query solving range is just the owned content.
					end: getHeaderEndFromNextStart(nextHeader),
					// The full scope of the section will be restored once matched.
					extendedEnd: getHeaderEndFromNextStart(closingHeader)
				}
				baseSet.add(ref)
				headerList.push(item)
			}
		}
	}

	function getReferenceFromClause(clause: PartialClauseReference) {
		const validatedReference = validatePath(clause.reference, undefined, true)
		if (validatedReference === false) {
			errors.push({
				start: 0, end: 0, // TODO: Real numbers
				message: `Wiki reference "${clause.reference}" could not be validated.`
			})
			return null
		}
		const referencedNode = directory.getMatchesForPath(validatedReference, { bestOnly: true })
		if (!referencedNode || Array.isArray(referencedNode)) {
			errors.push({
				start: 0, end: 0, // TODO: Real numbers
				message: `Wiki reference "${clause.reference}" could not be resolved.`
			})
			return null
		}
		return referencedNode
	}

	/**
	 * Solves a given query and provides a reference iterator
	 * for the values it finds.
	 */
	async function getQueryReferenceIterator(query: Query, type: PartialClauseType) {
		const subqueryResult = await solveQuery(query, interop)
		if (subqueryResult.errors) {
			errors.push({
				start: 0, end: 0, // TODO: Real numbers,
				message: 'Subquery failed!'
			})
			return null
		}
		else {
			const effectiveMod = type.mod ?? (type.type === ClauseType.With ? ClauseMod.All : ClauseMod.Any)

			if (effectiveMod === ClauseMod.All) {
				return handler => {
					// Items must match all items contained in the set
					for (const item of subqueryResult.items) {
						const itemResult = handler(item, type.mod)
						if (!itemResult) return false
					}
					return true
				}
			}
			if (effectiveMod === ClauseMod.Any) {
				return handler => {
					// Items need only match one item contained in the set
					for (const item of subqueryResult.items) {
						const itemResult = handler(item, type.mod)
						if (itemResult) return true
					}
				}
			}
			log.error('Unandled mod', type)
			return null
		}
	}

	/**
	 * Creates a function that will iterate over all of the items represented by a clause.
	 * @param clause The clause to check. Technically only works for reference & query clauses.
	 * @returns A function that will iterate over all referenced items. Null if there is an error. Undefined if the clause is not one that would contain references.
	 */
	async function getReferenceIterator(clause: Clause): Promise<ReferenceIterator> {
		if ('reference' in clause) {
			const referencedNode = getReferenceFromClause(clause)
			if (!referencedNode) return null

			if (referencedNode.fileType === queryFileType) {
				// This is referencing a query, which should act like a subquery
				const info = await getFileData<QueryInfo>(referencedNode)
				if (info === null) {
					errors.push({
						start: 0, end: 0, // TODO: Real numbers
						message: `Could not get query info from "${clause.reference}".`
					})
					return null
				}

				// Query must be parsed before it can be solved like a standard subquery
				const queryResult = parseQueryText(info.queryString.value)
				if (queryResult.errors || !queryResult.query) {
					errors.push({
						start: 0, end: 0, // TODO: Real numbers
						message: `Could not parse query in "${clause.reference}".`
					})
					return null
				}

				return getQueryReferenceIterator(queryResult.query, clause)
			}
			else {
				return handler => {
					// Implicit any for single references
					return handler(referencedNode, ClauseMod.Any)
				}
			}
		}
		if ('query' in clause) {
			return getQueryReferenceIterator(clause.query, clause)
		}
	}

	const contentsMap = new Map<string, TreeNodeReference>()

	async function cacheNodeContents(ref: TreeNodeOrReference) {
		if (isNode(ref)) {
			ref = createReference(ref, true)
		}
		if (!ref.content || !ref.lines) {
			const cache = contentsMap.get(ref.path)
			if (cache) {
				ref.content = cache.content
				ref.lines = cache.lines
			}
			else {
				ref.content = await getFileContents(ref.path) || ''
				ref.lines = ref.content.split('\n')
				contentsMap.set(ref.path, ref)
			}
		}
		return ref
	}

	async function solveClause(clause: Clause, set: Set<TreeNodeOrReference>) {
		if (clause.type === ClauseType.Named) {
			return new Set(queryFilter(set, n => {
				let name: string = null
				if (isReference(n)) {
					name = n.title ?? getNodeFromReference(n, directory).name
				}
				else {
					name = n.name
				}

				return getTextAnnotations(name, clause, fullRange, 'name')
			}))
		}
		else if (clause.type === ClauseType.In) {
			const iterator = await getReferenceIterator(clause)
			if (iterator) {
				return new Set(filterIterator(set, item => {
					return iterator((reference, mod) => {
						if (mod === undefined) {
							// This is a raw "is this in the set" check
							return areNodesOrReferencesEquivalent(item, reference)
						}

						const referenceNode = getNode(reference, directory)

						if (referenceNode.fileType === 'folder') {
							let parent: TreeNode = null
							if (isSubReference(item)) {
								parent = getNodeFromReference(item, directory)
							}
							else {
								parent = directory.getParent(item.path)
							}

							// Need to check all parents
							while (parent) {
								if (parent == referenceNode) return true
								parent = directory.getParent(parent.path)
							}

							return false
						}

						return false
					})
				}))
			}
			return emptySet
		}
		else if (clause.type === ClauseType.With) {
			const iterator = await getReferenceIterator(clause)
			if (iterator) {
				return new Set(filterIterator(set, item => {
					return iterator(reference => {
						if (isSubReference(item)) {
							log.warn('References in sub references not yet supported!', item)
							return false
						}
						const node = getNode(item, interop.directory)
						if (node) {
							for (const connection of IndexData.outgoingConnections(node.meta)) {
								if (connection.to === reference.path) {
									return true
								}
							}
						}
						// TODO: sub-section references
						return false;
					})
				}))
			}
			else if (iterator === null) {
				log.error(`Failed to create a reference iterator for clause:`, clause)
				// The clause was _set up_ for holding references,
				// but resolving the reference _failed_
				return emptySet
			}
			else if ('tag' in clause) {
				const tagPath = getTagPath(clause.tag.names)
				const searchTag = directory.get(tagPath)
				if (!searchTag) return emptySet // Not an error: user just searched for a tag that doesn't exist

				if (!isTagTreeNode(searchTag)) {
					log.warn(`Tag path "${tagPath}" does not resolve to a TagNode: `, searchTag)
					return emptySet
				}
				
				return new Set(queryFilter(set, item => {
					const node = getNode(item, directory)
					const range = isSubReference(item) ? item as Range : fullRange

					const annotations: Annotation[] = []

					for (const tag of IndexData.tags(node.meta)) {
						const tagNode = directory.get(tag.to)
						if (!tagNode) {
							log.error(`While filtering for tag "${searchTag.path}", found an item (${node.path}) with a tag reference that points to nothing (${tag.to})`, node)
							continue
						}
						if (!isTagTreeNode(tagNode)) {
							log.error(`While filtering for tag "${searchTag.path}", found an item (${node.path}) with a tag reference that points to a non-tag item (${tag.to})`, node, tagNode)
							continue
						}
						if (rangeContainsRange(range, tag) && tagContainsTag(searchTag.names, tagNode.names)) {
							annotations.push({
								start: tag.start,
								end: tag.end,
								data: tag
							})
						}
					}

					return annotations
				}))
			}
			else if ('todo' in clause) {
				return new Set(queryFilter(set, item => {
					const node = getNode(item, directory)
					const range = isSubReference(item) ? item as Range : fullRange

					const targetState = clause.todo
					
					const annotations: Annotation[] = []
					
					for (const todo of IndexData.todos(node.meta)) {
						if (rangeContainsRange(range, todo) && doTodoStatesMatch(todo.state, targetState)) {
							annotations.push({
								start: todo.start,
								end: todo.end,
								data: todo
							})
						}
					}

					return annotations
				}))
			}
			else if ('text' in clause || 'regex' in clause) {
				const contentsResult = await Promise.all(mapIterator(set, async ref => {

					if (!isTextReadable(ref)) return null

					ref = await cacheNodeContents(ref)

					const range = isSubReference(ref) ? ref as Range : fullRange

					const annotations = getTextAnnotations(ref.content, clause, range)
					if (annotations && annotations.length) {

						if (!ref.annotations) ref.annotations = annotations
						else ref.annotations.push(...annotations)

						for (const annotation of annotations) {
							if ((annotation.target ?? 'content') !== 'content') continue;

							let lineStart = 0
							for (const line of ref.lines) {
								const lineEnd = lineStart + line.length

								if (annotation.start < lineEnd) {
									if (!ref.preview) ref.preview = []
									addPreviewToReference(ref, {
										start: lineStart,
										content: line
									})
									break
								}

								lineStart = lineEnd + 1
							}
						}

						return ref
					}

					return null
				}))

				return new Set<TreeNodeOrReference>(contentsResult.filter(ref => ref != null))
			}
		}

		errors.push({
			start: 0, end: 0, // TODO: Real numbers
			message: `Unhandled clause: ${printClause(clause)}`
		})
		return emptySet
	}

	async function solveGroup(group: ClauseGroup, set: Set<TreeNodeOrReference>): Promise<Set<TreeNodeOrReference>> {

		let sourceSet: Set<TreeNodeOrReference> = group.mod === ClauseGroupMod.Not ? new Set(set) : set

		if (group.join === 'and') {
			for (let i = 0; i < group.clauses.length && set.size > 0; i++) {
				const item = group.clauses[i]
				if (isGroup(item)) {
					set = await solveGroup(item, set)
				}
				else {
					set = await solveClause(item, set)
				}
			}
		}
		else if (group.join === 'or') {
			const sets = await Promise.all(group.clauses.map(item => {
				if (isGroup(item)) {
					return solveGroup(item, set)
				}
				return solveClause(item, set)
			}))
			
			set = sets[0]
			for (let i = 1; i < sets.length; i++) {
				addAllToSet(set, sets[i])
			}
		}
		else {
			throw new Error(`Malformed group join "${group.join}`)
		}

		if (group.mod === ClauseGroupMod.Not) {

			const idSet = new Set<string>()
			for (const item of set)
			{
				// TODO: support for sub-file references
				idSet.add(item.path)
			}

			// Negate the group
			return new Set(queryFilter(sourceSet, i => !idSet.has(i.path)))
		}
		
		return set
	}

	if (errors.length) {
		return { query, errors }
	}

	const items = [...mapIterator(await solveGroup(query, baseSet), item => {
		if (isNode(item)) return createReference(item)

		cleanReference(item)

		if (isSolverReference(item)) {
			item.end = item.extendedEnd
			delete item.extendedEnd
		}

		return item
	})]

	return { query, items }
}
