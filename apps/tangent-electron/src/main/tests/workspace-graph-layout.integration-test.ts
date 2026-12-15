import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import fs from 'fs'
import os from 'os'
import path from 'path'
import { wait } from '@such-n-such/core'
import Workspace from 'main/Workspace'
import { buildGraph, pathToGraphId } from 'common/graph/buildGraph'
import { layoutGraph } from 'common/graph/layoutGraph'
import { createSavedLayout, parseSavedLayout, renameInSavedLayout, serializeSavedLayout } from 'common/graph/savedGraphLayout'

describe('Graph layout persistence', () => {
	let workspacePath: string = null
	let workspace: Workspace = null

	beforeAll(async () => {
		workspacePath = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tangent-graph-layout-'))
		await fs.promises.writeFile(path.join(workspacePath, 'A.md'), 'Links to [[B]] and [[C]].')
		await fs.promises.writeFile(path.join(workspacePath, 'B.md'), 'Links back to [[A]].')
		await fs.promises.writeFile(path.join(workspacePath, 'C.md'), 'Nothing here.')
		workspace = await Workspace.loadWorkspace(workspacePath)
	})

	afterAll(async () => {
		await workspace.watcherIdleHandle()
		await workspace.close()
		await fs.promises.rm(workspacePath, { recursive: true, force: true })
	})

	function layoutPath() {
		return path.join(workspacePath, '.tangent', 'generated', 'graphLayout.json')
	}

	function currentGraph() {
		return buildGraph(workspace.contentsStore.files)
	}

	test('Reads nothing before a layout is saved', async () => {
		expect(await workspace.readGraphLayout()).toBeNull()
	})

	test('Reloads exactly what was saved', async () => {
		const graph = currentGraph()
		const saved = createSavedLayout(graph, layoutGraph(graph))
		await workspace.writeGraphLayout(serializeSavedLayout(saved))

		const reloaded = parseSavedLayout(await workspace.readGraphLayout())
		expect(reloaded.layout).toEqual(saved.layout)
		// Nothing changed, so the reloaded layout is current and needs no computation
		expect(reloaded.fingerprint).toBe(createSavedLayout(currentGraph(), reloaded.layout).fingerprint)
	})

	test('Leaves one complete layout after overlapping saves', async () => {
		const graph = currentGraph()
		const layout = layoutGraph(graph)
		const texts = [1, 2, 3, 4, 5].map(shift => serializeSavedLayout(createSavedLayout(graph,
			new Map([...layout].map(([id, p]) => [id, { x: p.x + shift, y: p.y }])))))

		await Promise.all(texts.map(text => workspace.writeGraphLayout(text)))

		expect(await workspace.readGraphLayout()).toBe(texts[texts.length - 1])
		expect(fs.existsSync(layoutPath() + '.tmp')).toBe(false)
	})

	test('Reads a layout that is still being saved', async () => {
		const graph = currentGraph()
		const text = serializeSavedLayout(createSavedLayout(graph,
			new Map(graph.nodes.map((n, i) => [n.id, { x: i, y: 100 }]))))
		const write = workspace.writeGraphLayout(text)
		expect(await workspace.readGraphLayout()).toBe(text)
		await write
	})

	test('Treats a corrupt file as missing', async () => {
		await fs.promises.writeFile(layoutPath(), '{ "version": 1, "nodes": ')
		const text = await workspace.readGraphLayout()
		expect(text).not.toBeNull()
		expect(parseSavedLayout(text)).toBeNull()
	})

	test('Keeps a note\'s position through a rename on disk, matching the re-indexed notes', async () => {
		const graph = currentGraph()
		const saved = createSavedLayout(graph, layoutGraph(graph))
		const before = saved.layout.get('B.md')

		// The workspace is loaded by its real path, which may differ from the temp path (e.g. /private/var on macOS)
		const root = workspace.contentsStore.files.path
		const oldPath = path.join(root, 'B.md')
		const newPath = path.join(root, 'Renamed.md')
		await workspace.move(oldPath, newPath)
		await wait(160)
		await workspace.watcherIdleHandle()

		const renamed = renameInSavedLayout(saved,
			pathToGraphId(root, oldPath),
			pathToGraphId(root, newPath))
		const after = currentGraph()

		expect(after.nodes.map(n => n.id)).toContain('Renamed.md')
		expect(renamed.layout.get('Renamed.md')).toEqual(before)
		// The renamed layout matches the index, so the graph isn't stale after a rename
		expect(renamed.fingerprint).toBe(createSavedLayout(after, renamed.layout).fingerprint)
	})
})
