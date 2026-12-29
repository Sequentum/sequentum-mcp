# Sequentum MCP

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

The Sequentum MCP server connects AI clients to [Sequentum](https://www.sequentum.com) over the [Model Context Protocol](https://modelcontextprotocol.io), so they can build, run, schedule and monitor web data agents. Sequentum hosts it, so there is nothing to install:

    https://mcp.sequentum.com/mcp

## Documentation

Everything about using the server is on docs.sequentum.com:

- [Overview](https://docs.sequentum.com/mcp/overview): what it does and what you need
- [Connect](https://docs.sequentum.com/mcp/connect): client setup, sign-in, tokens, security and [troubleshooting](https://docs.sequentum.com/mcp/connect#troubleshooting)
- [Tools](https://docs.sequentum.com/mcp/tools): parameters, results, scopes and limits
- [Prompts, resources and skills](https://docs.sequentum.com/mcp/prompts-and-resources)
- [Agent registration](https://docs.sequentum.com/api-reference/agent-registration): for agents without a browser

The docs describe the released server. This branch may be ahead of it: see the [changelog](./CHANGELOG.md).

<!-- The sequentum-mcp npm deprecation notice links to this id; do not remove it. -->
<a id="deprecated-stdio-and-api-key-auth"></a>

## Local stdio mode (removed)

Running the server locally with `npx sequentum-mcp` and `SEQUENTUM_API_KEY` was removed in 3.0.1, and the published npm versions are unsupported. [Connect to the hosted server](https://docs.sequentum.com/mcp/connect#removed-stdio-and-api-key-auth) instead.

## Development

This repository uses [pnpm](https://pnpm.io), not npm. `npm install` is refused on purpose.
You need Node 22 or newer (`.nvmrc` pins 24, which the Docker image runs). Corepack installs
the pnpm version named in `package.json`. It ships with Node 22 and 24; on Node 25 or newer,
install it first with `npm install -g corepack`:

```bash
corepack enable
pnpm install
pnpm test
pnpm run build
```

pnpm runs no dependency install scripts unless the package is listed under `allowBuilds` in
`pnpm-workspace.yaml`. If `pnpm install` reports an ignored build script after a dependency
change, add the package there: `true` if it needs the script to work, `false` otherwise.

Arguments go straight after the script name, without npm's `--`
(`pnpm run probe --env qa --mode log-only`). pnpm passes a `--` on to the script.

See also:

- [AGENTS.md](./AGENTS.md): the end-to-end suite and naming conventions
- [docs/operating.md](./docs/operating.md): server settings, rate limiting, CORS and logs
- [docs/oauth-scope-probe.md](./docs/oauth-scope-probe.md): checking scope enforcement against QA

## Privacy Policy

The Sequentum MCP Server accesses your Sequentum account data — including agent metadata, run history, scheduled tasks, billing information, and output files — solely to fulfill the requests you make through your AI assistant. By default, the MCP server acts as an authenticated proxy between your MCP client and the Sequentum API: request data is forwarded to the API and responses are returned to your client without being persisted or shared with third parties.

Operators may enable verbose request logging via the `DEBUG=1` environment variable for troubleshooting. In that mode the server redacts `Authorization`, `Cookie`, and `x-api-key` headers, but writes request bodies (which may include tool arguments) to stderr. The hosted server at `mcp.sequentum.com` does not run with `DEBUG=1`.

For the full Sequentum privacy policy, see [https://www.sequentum.com/privacy-policy](https://www.sequentum.com/privacy-policy).

## License

MIT © [Sequentum](https://sequentum.com)
