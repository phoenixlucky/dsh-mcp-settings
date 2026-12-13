/** Types for the local parent-environment scrub. */
/**
 * The ambient parent environment minus credential-shaped names and all `DSH_*` names.
 * @returns a fresh environment object safe to hand to a child spawn.
 */
export declare function scrubbedParentEnv(): Record<string, string>
