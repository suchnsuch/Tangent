/*
 * A force simulation modeled on d3-force (https://github.com/d3/d3-force, ISC).
 * It is deterministic: randomness comes from the given seeded generator, it runs a fixed
 * number of steps, and the core loop only uses `+ - * / sqrt`.
 */

/** How much velocity is lost each step, like friction. The same as d3's default. */
const VELOCITY_DECAY = 0.4

export interface ForceSimulation {
	count: number
	x: Float64Array
	y: Float64Array
	vx: Float64Array
	vy: Float64Array
	/** A seeded generator giving numbers in `[0, 1)` */
	random: () => number
}

export type Force = (sim: ForceSimulation, alpha: number) => void

export interface ForceLink {
	source: number
	target: number
}

export interface RunForcesOptions {
	steps: number
	/** The starting "temperature" of the simulation */
	alpha?: number
	/** How much alpha shrinks each step. d3's default takes alpha from 1 to 0.001 in 300 steps. */
	alphaDecay?: number
}

export function createSimulation(count: number, random: () => number): ForceSimulation {
	return {
		count,
		x: new Float64Array(count),
		y: new Float64Array(count),
		vx: new Float64Array(count),
		vy: new Float64Array(count),
		random
	}
}

export function runForces(sim: ForceSimulation, forces: Force[], options: RunForcesOptions) {
	let alpha = options.alpha ?? 1
	const alphaDecay = options.alphaDecay ?? 0.0228
	const keptVelocity = 1 - VELOCITY_DECAY
	const { count, x, y, vx, vy } = sim

	for (let step = 0; step < options.steps; step++) {
		alpha -= alpha * alphaDecay

		for (const force of forces) {
			force(sim, alpha)
		}

		for (let i = 0; i < count; i++) {
			vx[i] *= keptVelocity
			vy[i] *= keptVelocity
			x[i] += vx[i]
			y[i] += vy[i]
		}
	}
}

function jiggle(random: () => number) {
	return (random() - 0.5) * 1e-6
}

interface Quad {
	size: number
	/** Center of charge */
	cx: number
	cy: number
	/** Total charge of the nodes within */
	charge: number
	children: Quad[] | null
	/** Node indices, for leaves only */
	nodes: number[] | null
}

const MAX_QUAD_DEPTH = 32

/** The nodes being simulated, and how strongly each repels or attracts the rest */
interface Bodies {
	x: Float64Array
	y: Float64Array
	charges: Float64Array
}

/** The part of the layout a quad covers */
interface Square {
	left: number
	top: number
	size: number
	/** How many times the layout was divided to get to it */
	depth: number
}

function buildQuad(bodies: Bodies, nodes: number[], square: Square): Quad {
	const quad = quadAround(bodies, nodes, square.size)
	if (nodes.length === 1 || square.depth >= MAX_QUAD_DEPTH) {
		quad.nodes = nodes
		return quad
	}

	quad.children = quarters(bodies, nodes, square).map(quarter => buildQuad(bodies, quarter.nodes, quarter.square))
	return quad
}

/** The quarters of a square that have any nodes in them */
function quarters({ x, y }: Bodies, nodes: number[], { left, top, size, depth }: Square) {
	const half = size / 2
	const midX = left + half
	const midY = top + half
	const buckets: number[][] = [[], [], [], []]
	for (const i of nodes) {
		buckets[(x[i] >= midX ? 1 : 0) + (y[i] >= midY ? 2 : 0)].push(i)
	}
	return buckets
		.map((bucket, b) => ({
			nodes: bucket,
			square: { left: b & 1 ? midX : left, top: b & 2 ? midY : top, size: half, depth: depth + 1 }
		}))
		.filter(quarter => quarter.nodes.length)
}

/** A quad with the charge of some nodes, without any content yet */
function quadAround({ x, y, charges }: Bodies, nodes: number[], size: number): Quad {
	// Like d3, the center is weighted by the size of each node's charge
	let cx = 0
	let cy = 0
	let charge = 0
	let weight = 0
	for (const i of nodes) {
		const w = Math.abs(charges[i])
		cx += x[i] * w
		cy += y[i] * w
		weight += w
		charge += charges[i]
	}
	return {
		size,
		cx: weight ? cx / weight : x[nodes[0]],
		cy: weight ? cy / weight : y[nodes[0]],
		charge,
		children: null,
		nodes: null
	}
}

/**
 * Repulsion (or attraction, for positive strength) between every pair of nodes,
 * approximated with a Barnes–Hut quadtree like d3's `forceManyBody`.
 * @param strength One strength for every node, or one per node (e.g. so hubs push harder)
 */
export function manyBodyForce(strength: number | Float64Array = -30, theta = 0.9, distanceMin = 1): Force {
	const theta2 = theta * theta
	const distanceMin2 = distanceMin * distanceMin

	return (sim, alpha) => {
		const { count, x, y, vx, vy, random } = sim
		if (count < 2) return

		const charges = typeof strength === 'number' ? new Float64Array(count).fill(strength) : strength
		const nodes: number[] = []
		let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
		for (let i = 0; i < count; i++) {
			nodes.push(i)
			if (x[i] < minX) minX = x[i]
			if (x[i] > maxX) maxX = x[i]
			if (y[i] < minY) minY = y[i]
			if (y[i] > maxY) maxY = y[i]
		}
		const size = Math.max(maxX - minX, maxY - minY) || 1
		const root = buildQuad({ x, y, charges }, nodes, { left: minX, top: minY, size, depth: 0 })

		const stack: Quad[] = []

		for (let i = 0; i < count; i++) {
			const xi = x[i]
			const yi = y[i]
			stack.push(root)

			while (stack.length) {
				const quad = stack.pop()

				if (quad.children) {
					let dx = quad.cx - xi
					let dy = quad.cy - yi
					let l = dx * dx + dy * dy
					if (quad.size * quad.size / theta2 < l) {
						// Far enough away to treat the whole quad as one body
						if (dx === 0) {
							dx = jiggle(random)
							l += dx * dx
						}
						if (dy === 0) {
							dy = jiggle(random)
							l += dy * dy
						}
						if (l < distanceMin2) l = Math.sqrt(distanceMin2 * l)
						const w = alpha * quad.charge / l
						vx[i] += dx * w
						vy[i] += dy * w
					}
					else {
						for (const child of quad.children) stack.push(child)
					}
					continue
				}

				for (const j of quad.nodes) {
					if (j === i) continue
					let dx = x[j] - xi
					let dy = y[j] - yi
					let l = dx * dx + dy * dy
					if (dx === 0) {
						dx = jiggle(random)
						l += dx * dx
					}
					if (dy === 0) {
						dy = jiggle(random)
						l += dy * dy
					}
					if (l < distanceMin2) l = Math.sqrt(distanceMin2 * l)
					const w = alpha * charges[j] / l
					vx[i] += dx * w
					vy[i] += dy * w
				}
			}
		}
	}
}

/**
 * Springs pulling linked nodes toward a resting distance, like d3's `forceLink`.
 * Links should be unique; strength and bias follow d3's defaults so hubs stay stable.
 */
export function linkForce(links: ForceLink[], nodeCount: number, distance = 30): Force {
	const linkCounts = new Uint32Array(nodeCount)
	for (const link of links) {
		linkCounts[link.source]++
		linkCounts[link.target]++
	}
	const strengths = links.map(l => 1 / Math.min(linkCounts[l.source], linkCounts[l.target]))
	const biases = links.map(l => linkCounts[l.source] / (linkCounts[l.source] + linkCounts[l.target]))

	return (sim, alpha) => {
		const { x, y, vx, vy, random } = sim
		for (let k = 0; k < links.length; k++) {
			const s = links[k].source
			const t = links[k].target
			let dx = x[t] + vx[t] - x[s] - vx[s] || jiggle(random)
			let dy = y[t] + vy[t] - y[s] - vy[s] || jiggle(random)
			let l = Math.sqrt(dx * dx + dy * dy)
			l = (l - distance) / l * alpha * strengths[k]
			dx *= l
			dy *= l
			const b = biases[k]
			vx[t] -= dx * b
			vy[t] -= dy * b
			vx[s] += dx * (1 - b)
			vy[s] += dy * (1 - b)
		}
	}
}

/**
 * Pulls every node toward a point, like d3's `forceX` and `forceY` combined
 */
export function gravityForce(strength = 0.1, centerX = 0, centerY = 0): Force {
	return (sim, alpha) => {
		const { count, x, y, vx, vy } = sim
		const scaled = strength * alpha
		for (let i = 0; i < count; i++) {
			vx[i] += (centerX - x[i]) * scaled
			vy[i] += (centerY - y[i]) * scaled
		}
	}
}
