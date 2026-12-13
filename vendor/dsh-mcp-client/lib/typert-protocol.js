/**
 * Local stand-in for the two `@deepseek-ai/dsh-typert-protocol` entry points this bundle uses.
 *
 * Why a copy exists: the Host's Typert Gateway discovers exports through *data* on the Service
 * prototype — the string-keyed `@deepseek-ai/dsh-typert-protocol/remote-methods` descriptor plus a
 * `typertRemote` binding on the instance (`resolveSrcDescriptor` / `collectSrcClaims` in
 * `@deepseek-ai/dsh-api-gateway`) — not through `instanceof` on the protocol classes. Shipping the
 * same shapes from this package removes a host-package dependency without changing what the
 * Gateway reads. `vendor/dsh-mcp-client/lib/managed.js` already wrote that descriptor by hand for
 * `revealSecret`, so the contract is the record, not the class.
 *
 * The decorator, the descriptor format (version 1), and the lazy info builder below are ports of
 * `@deepseek-ai/dsh-typert-protocol` 0.2.2-alpha.3 (`lib/index.js`, `lib/types/remote-info.js`).
 * Keep them in step when re-vendoring; `scripts/test-typert-metadata.mjs` exercises the result
 * through the Host gate.
 */
import { Context, Service } from '@deepseek-ai/cordis'

/** Property key the Host reads Remote markers from. */
const REMOTE_METHOD_DESCRIPTOR = '@deepseek-ai/dsh-typert-protocol/remote-methods'
const SEGMENT_PATTERN = /^[A-Za-z0-9_$.-]+$/

/** Validate one namespace, method, or export name against the endpoint grammar. */
function validateName(subject, value) {
	if (typeof value !== 'string' || value === '.' || value === '..' || !SEGMENT_PATTERN.test(value)) {
		throw new TypeError(`typert-protocol: ${subject} must contain only RPC endpoint segment characters`)
	}
}

function readRemoteMethodDescriptor(prototype) {
	const property = Object.getOwnPropertyDescriptor(prototype, REMOTE_METHOD_DESCRIPTOR)
	if (property === undefined) return undefined
	const descriptor = property.value
	if (descriptor === null || typeof descriptor !== 'object') throw new TypeError('typert-protocol: Remote method descriptor must be an object')
	if (Reflect.get(descriptor, 'version') !== 1) throw new TypeError(`typert-protocol: unsupported Remote method descriptor version ${String(Reflect.get(descriptor, 'version'))}`)
	const methods = Reflect.get(descriptor, 'methods')
	if (!Array.isArray(methods)) throw new TypeError('typert-protocol: Remote method descriptor methods must be an array')
	return descriptor
}

/** Freeze one marker onto a prototype; identical re-declaration is a no-op, a conflict throws. */
function mark(prototype, method, invocation, { mode, exportName, resources } = {}) {
	const descriptor = readRemoteMethodDescriptor(prototype)
	const marker = Object.freeze({
		method,
		...exportName === undefined || exportName === method ? {} : { exportName },
		...mode === undefined ? {} : { mode },
		invocation: Object.freeze(invocation),
		...resources === undefined ? {} : { resources },
	})
	const current = descriptor?.methods.find((candidate) => candidate.method === method)
	if (current !== undefined) {
		const same = current.exportName === marker.exportName
			&& current.mode === marker.mode
			&& current.resources === marker.resources
			&& sameInvocation(current.invocation, invocation)
		if (same) return
		throw new Error(`typert-protocol: Remote method "${method}" has conflicting invocation markers`)
	}
	Object.defineProperty(prototype, REMOTE_METHOD_DESCRIPTOR, {
		configurable: true,
		value: Object.freeze({ version: 1, methods: Object.freeze([...(descriptor?.methods ?? []), marker]) }),
	})
}

function sameInvocation(left, right) {
	if (left.kind === 'direct') return right.kind === 'direct'
	if (right.kind === 'direct') return false
	return left.context === right.context
}

function addMarkerInitializer(context, invocation, options = {}) {
	if (context.private || context.static || typeof context.name !== 'string') {
		throw new TypeError('typert-protocol: Remote decorators require a public instance method with a string name')
	}
	const method = context.name
	context.addInitializer(function () {
		const prototype = Object.getPrototypeOf(this)
		if (prototype === null) throw new TypeError(`typert-protocol: cannot mark Remote method "${method}" on an object without a prototype`)
		mark(prototype, method, invocation, options)
	})
}

const REMOTE_OPTION_KEYS = new Set(['name', 'mode', 'resources'])

function markerOptions(options, accepted, requirement) {
	const keys = Reflect.ownKeys(options)
	if (keys.length === 0 || keys.some((key) => typeof key !== 'string' || !accepted.has(key)) || (Object.hasOwn(options, 'mode') && options.mode !== 'stream')) {
		throw new TypeError(`typert-protocol: ${requirement}`)
	}
	const { mode, name, resources } = options
	if (name !== undefined) validateName('Remote export name', name)
	return {
		...mode === undefined ? {} : { mode },
		...name === undefined ? {} : { exportName: name },
		...resources === undefined ? {} : { resources: resourceReaders(resources) },
	}
}

function resourceReaders(resources) {
	const readers = {}
	for (const [kind, reader] of Object.entries(resources)) {
		if (typeof reader !== 'function') throw new TypeError(`typert-protocol: Remote resource reader "${kind}" must be a function`)
		readers[kind] = reader
	}
	if (Object.keys(readers).length === 0) throw new TypeError('typert-protocol: Remote resources require at least one reader')
	return Object.freeze(readers)
}

/**
 * Mark one public instance method as a direct Remote export.
 * @param methodExportOrOptions - optional export name, or `{ name, mode, resources }`.
 * @param context - decorator context supplied by the compiler helper.
 */
export function Remote(methodExportOrOptions, context) {
	if (typeof methodExportOrOptions === 'string') {
		validateName('Remote export name', methodExportOrOptions)
		return decorate({ kind: 'direct' }, { exportName: methodExportOrOptions })
	}
	if (typeof methodExportOrOptions === 'object' && methodExportOrOptions !== null) {
		return decorate({ kind: 'direct' }, markerOptions(methodExportOrOptions, REMOTE_OPTION_KEYS, 'Remote options require name, mode: "stream", or resources'))
	}
	if (context === undefined) throw new TypeError('typert-protocol: Remote decorator context is missing')
	addMarkerInitializer(context, { kind: 'direct' })
}

function decorate(invocation, options = {}) {
	return function (_method, context) {
		addMarkerInitializer(context, invocation, options)
	}
}

/** Read the markers attached to a live Service's class prototype. */
export function remoteMethods(service) {
	const prototype = Object.getPrototypeOf(service)
	if (prototype === null) return []
	return (readRemoteMethodDescriptor(prototype)?.methods ?? []).map((marker) => ({ ...marker }))
}

/** Let `ctx.invocation` read as undefined outside a Remote call instead of throwing. */
function provideInvocationAccessor(ctx) {
	// `ctx.root` and `root.reflect` are resolved through the owning fiber's injects, so a Service
	// mounted without them (this bundle declares `inject: ['tools']`) cannot read the root
	// registry. The accessor only refines what an out-of-call `ctx.invocation` read returns; the
	// Gateway still shadows it per call, so a refusal here must not fail the mount.
	try {
		const root = ctx.root
		if (Object.hasOwn(root.reflect.props, 'invocation')) return
		root.accessor('invocation', { get: () => undefined })
	} catch {
		/* no root/reflect access on this fiber: leave `ctx.invocation` to the Gateway's call context */
	}
}

/**
 * Cordis Service base that also publishes the Gateway's source-mode binding.
 *
 * `typertRemote` is the whole interop surface: the Gateway reads it off the instance, compares
 * `namespace`, and pairs it with the prototype markers above.
 */
export class TypertRemoteService extends Service {
	/**
	 * @param ctx - owning Cordis context.
	 * @param serviceKey - exact Cordis service key and default wire namespace.
	 * @param options - optional wire namespace.
	 */
	constructor(ctx, serviceKey, options = {}) {
		super(ctx, serviceKey)
		const namespace = options.namespace ?? this.name
		validateName('namespace', namespace)
		const owner = Reflect.get(this, 'ctx')
		if (Context.is(owner)) provideInvocationAccessor(owner)
		this.typertRemote = Object.freeze({ service: this, serviceKey: this.name, namespace })
	}
}

/**
 * Lazy assembly of one generated Remote definition set using caller-supplied Zod.
 * Port of `createTypertRemoteInfo` from the same protocol release: parsers and JSON Schema
 * projections are built on first access, never at import time.
 * @param spec - compiler-produced method facts.
 * @param zod - the generated artifact's Zod runtime.
 */
export function createTypertRemoteInfo(spec, zod) {
	return new RemoteInfo(spec, zod)
}

class RemoteInfo {
	constructor(spec, zod) {
		this.spec = spec
		this.zod = zod
	}

	get package() { return this.spec.package }
	get descriptors() { return this.resolve().descriptors }
	get methods() { return this.resolve().methods }

	resolve() {
		if (this.index !== undefined) return this.index
		const zod = this.zod
		const descriptors = []
		const methods = Object.create(null)
		for (const [endpoint, definition] of Object.entries(this.spec.methods)) {
			const separator = endpoint.indexOf('/')
			const namespace = endpoint.slice(0, separator)
			const method = endpoint.slice(separator + 1)
			const parameters = definition.parameters.map((parameter) => ({ ...parameter, wire: parameter.wire ?? parameter.name }))
			const descriptor = {
				...definition,
				id: `${this.spec.package}#${endpoint}`,
				namespace,
				method,
				parameters,
				result: definition.result.description === undefined ? definition.result : new ResultValue(definition.result),
			}
			if (definition.invocation.kind === 'direct') {
				const inputs = []
				const direct = Object.assign(descriptor, {
					input(options) {
						const strict = options?.strict === true
						return (inputs[strict ? 1 : 0] ??= new NamedInput(parameters, strict, zod))
					},
					invoke(remote, input, signal) {
						const named = input
						const values = parameters.map((parameter) => named[parameter.wire])
						if (definition.cancellation !== undefined) values.push(signal)
						const receiver = Reflect.get(remote, namespace)
						const call = Reflect.get(receiver, method)
						return call.apply(receiver, values)
					},
				})
				methods[endpoint] = direct
			}
			descriptors.push(descriptor)
		}
		return (this.index = { descriptors, methods })
	}
}

function optional(parameter) {
	return parameter.source === 'json' && parameter.acceptsUndefined === true
}

class NamedInput {
	constructor(parameters, strict, zod) {
		this.parameters = parameters
		this.strict = strict
		this.zod = zod
	}

	codec(parameter) {
		return this.strict ? parameter.strictCodec : parameter.codec
	}

	create = () => (this.schema ??= this.zod.strictObject(Object.fromEntries(this.parameters.map((parameter) => {
		const value = this.codec(parameter).create()
		return [parameter.wire, optional(parameter) ? value.optional() : value.nonoptional()]
	}))))

	get jsonSchema() { return this.project().jsonSchema }
	get jsonSchemaError() { return this.project().jsonSchemaError }

	project() {
		if (this.projection !== undefined) return this.projection
		const unavailable = this.parameters.find((parameter) => this.codec(parameter).jsonSchema === undefined)
		if (unavailable !== undefined) {
			return (this.projection = { jsonSchemaError: this.codec(unavailable).jsonSchemaError ?? `No JSON Schema for parameter ${unavailable.wire}` })
		}
		return (this.projection = {
			jsonSchema: {
				type: 'object',
				properties: Object.fromEntries(this.parameters.map((parameter) => [parameter.wire, {
					...this.codec(parameter).jsonSchema,
					...(parameter.description === undefined ? {} : { description: parameter.description }),
				}])),
				required: this.parameters.filter((parameter) => !optional(parameter)).map((parameter) => parameter.wire),
				additionalProperties: false,
			},
		})
	}
}

class ResultValue {
	constructor(spec) {
		this.spec = spec
	}

	get mode() { return this.spec.mode }
	get typeSymbol() { return this.spec.typeSymbol }
	get create() { return this.spec.create }
	get decode() { return this.spec.decode }
	get encode() { return this.spec.encode }
	get description() { return this.spec.description }
	get jsonSchemaError() { return this.spec.jsonSchemaError }

	get jsonSchema() {
		if (this.projection === undefined) {
			const schema = this.spec.jsonSchema
			this.projection = { value: schema === undefined ? undefined : { ...schema, description: this.spec.description } }
		}
		return this.projection.value
	}
}
