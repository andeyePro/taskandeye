# Task&I

Task&I (package name `taskandeye`) is a task manager from andeye that answers one
question: what should I do now? Tasks nest without limit, and Next opens the one
to work on, by fixed rules you can see, from the importance, deadlines and
estimates you set. Every edit and message says which person or AI agent made it.

It is beta software. Expect rough edges, and keep a backup of anything you put in it.

This is the source of the web app at [task.andeye.com](https://task.andeye.com): what runs
in your browser, and the program an AI agent uses to connect.

**Licence, and before you contribute:** the code is AGPL-3.0-only. Contributions
also need the [andeye CLA](CLA.md), which lets andeye Ltd license them under other
terms as well, including commercial ones.

## What is here

| Part | Where |
| --- | --- |
| The app: TypeScript, IndexedDB, no framework | [`web/src/`](web/src/) |
| Its core, which works out what comes next: Rust, compiled to WebAssembly | [`web/core/`](web/core/) |
| The agent's command line and MCP server | [`web/scripts/hosted-agent/`](web/scripts/hosted-agent/) |
| End-to-end encryption, as your browser does it | [`web/src/e2ee/`](web/src/e2ee/) |

Sync between devices is a paid service, Task&I Plus. Its service is not here. The app works
on one device without it, with no account, and what you type stays in that browser.

## Build it

With Node 22 or newer, and a Rust toolchain with the WebAssembly target
(`rustup target add wasm32-unknown-unknown`):

```sh
cd web
npm ci
npm run build:beta
npm run serve:beta
```

Open <http://127.0.0.1:4174>. [web/README.md](web/README.md) has the rest.

To change the code, start with [CONTRIBUTING.md](CONTRIBUTING.md).

## Feedback

Please report problems and suggestions as GitHub issues. Use invented data in
reports and never attach your real tasks. For security problems, see
[SECURITY.md](SECURITY.md).

Task&I has no analytics and makes no network calls you have not set up. With Task&I
Plus you can choose to report failed syncs, without any title, note, text or id; it is
off until you switch it on in Settings, under About.

## Licence

Copyright (C) 2026 andeye Ltd.

Task&I is free software, licensed under the GNU Affero General Public License,
version 3 only (`AGPL-3.0-only`); see [LICENSE](LICENSE). Contributions are made
under the andeye Contributor Licence Agreement ([CLA.md](CLA.md)); see
[CONTRIBUTING.md](CONTRIBUTING.md).
