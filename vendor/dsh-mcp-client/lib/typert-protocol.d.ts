/**
 * Types for the local Typert protocol stand-in.
 *
 * Runtime interop is by data (prototype markers plus the `typertRemote` binding), so these
 * declarations only have to satisfy our own generated artifacts and any consumer that type-checks
 * the vendored runtime. They intentionally describe the structural contract instead of importing
 * the Host's protocol package.
 */
import type { Context, Service } from '@deepseek-ai/cordis'

/** One Remote export marker as the Host Gateway reads it. */
export interface RemoteMethodMarker {
	readonly method: string
	readonly exportName?: string
	readonly mode?: 'stream'
	readonly invocation: { readonly kind: 'direct' } | { readonly kind: 'context'; readonly context: string }
	readonly resources?: Readonly<Record<string, (...args: never[]) => unknown>>
}

/** Options accepted by the `Remote` decorator. */
export interface RemoteOptions {
	readonly name?: string
	readonly mode?: 'stream'
	readonly resources?: Readonly<Record<string, (...args: never[]) => unknown>>
}

/**
 * Mark one public instance method as a direct Remote export.
 * @param methodExportOrOptions - optional export name, or decorator options.
 * @param context - decorator context supplied by the compiler helper.
 */
export declare function Remote(
	methodExportOrOptions?: string | RemoteOptions,
	context?: unknown,
): void | ((method: unknown, context: unknown) => void)

/** Read the markers attached to a live Service's prototype. */
export declare function remoteMethods(service: object): RemoteMethodMarker[]

/** Cordis Service base that also publishes the Gateway's source-mode binding. */
export declare class TypertRemoteService extends Service {
	readonly typertRemote: {
		readonly service: TypertRemoteService
		readonly serviceKey: string
		readonly namespace: string
	}

	constructor(ctx: Context, serviceKey: string, options?: { namespace?: string })
}

/** Transport-level success or failure wrapper used by generated Remote signatures. */
export type RemoteResult<T> =
	| { readonly ok: true; readonly value: T }
	| { readonly ok: false; readonly error: { readonly code: string; readonly message: string } }

/** One generated Remote method descriptor. */
export interface TypertRemoteMethod<Input = object, Result = unknown> {
	readonly id?: string
	readonly namespace?: string
	readonly method?: string
	input(options?: { strict?: boolean }): unknown
	invoke(remote: unknown, input: Input, signal?: AbortSignal): Promise<Result> | Result
}

/** Lazy generated Remote definition set. */
export interface TypertRemoteInfo<Spec = Readonly<Record<string, TypertRemoteMethod>>> {
	readonly package: string
	readonly descriptors: readonly unknown[]
	readonly methods: Spec
}

/**
 * Build one lazy Remote definition set from compiler output.
 * @param spec - compiler-produced method facts.
 * @param zod - the generated artifact's Zod runtime.
 */
export declare function createTypertRemoteInfo(
	spec: unknown,
	zod: unknown,
): TypertRemoteInfo<Readonly<Record<string, TypertRemoteMethod>>>
