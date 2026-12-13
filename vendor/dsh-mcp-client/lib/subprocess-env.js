/**
 * Local replacement for the one `@deepseek-ai/dsh-subprocess` export this bundle used:
 * `scrubbedParentEnv()`.
 *
 * Ported from `@deepseek-ai/dsh-subprocess` 0.2.2-alpha.3. The original also folds in
 * `proxyEnvironmentForChild()` from `@deepseek-ai/dsh-http-proxy`, which reports the policy the
 * launcher resolved and installed process-wide. That policy is module-private to the Host, and
 * importing the proxy package would put back the dependency this file exists to remove, so this
 * copy keeps the ambient proxy variables untouched instead: a child sees exactly the proxy names
 * and values the parent process was launched with. The Host's refinement (adding
 * `NODE_USE_ENV_PROXY` and the loopback bypass entries for Node children) is therefore not
 * applied to stdio MCP servers started from this bundle — a Node-based stdio server under an
 * active proxy needs those variables or the flag set by the operator. Everything else — the
 * credential-shaped and `DSH_*` scrubs below — is identical.
 */

/** Credential-shaped environment names are never forwarded to a child implicitly. */
const SENSITIVE_ENV_PATTERN = /KEY|PASSWORD|SECRET|TOKEN/i
/** Namespace prefix reserved for harness-managed child environment facts. */
const DSH_ENV_PREFIX = 'DSH_'

/**
 * The ambient parent environment minus credential-shaped names and minus all `DSH_*` names —
 * the base every stdio MCP child starts from. `PATH`, `HOME`, locale, and proxy variables
 * survive, so child CLIs run normally; harness identity never leaks implicitly. A deliberately
 * forwarded credential goes through the transport's explicit `env`, which merges after this
 * scrub. Both scrubs match case-insensitively: Windows environment names are case-insensitive,
 * so a parent `dsh_*` entry would otherwise survive and read back as `$env:DSH_*` in the child.
 * @returns a fresh environment object safe to hand to a child spawn.
 */
export function scrubbedParentEnv() {
	const env = {}
	for (const [key, value] of Object.entries(process.env)) {
		if (value === undefined) continue
		if (SENSITIVE_ENV_PATTERN.test(key)) continue
		if (key.toUpperCase().startsWith(DSH_ENV_PREFIX)) continue
		env[key] = value
	}
	return env
}
