# Task&I web app

A TypeScript interface with no framework, a dependency-free Rust core compiled to WebAssembly, and IndexedDB for storage.
It works offline and keeps its data in the browser. Sync, for those who set it up, is end-to-end encrypted.

| Command | Output | What it is |
| --- | --- | --- |
| `npm run build:beta` | `dist-beta/` | The app with no server at all: ready for any static host. |
| `npm run build:hosted` | `dist-hosted/` | The app as at task.andeye.com, with the client side of Sync. It needs the service, which is not here. |
| `npm run build` | `dist/`, `.test-output/` | The modules the tests and the agent's program load. |

## Run and check

Install Node 22 or newer and a stable Rust toolchain with the `wasm32-unknown-unknown` target. Then, in this directory:

```sh
npm ci
npm run build && npm run build:hosted
npm run check
npm test
cargo test --manifest-path core/Cargo.toml
npm run build:beta && npm run serve:beta
```

Set `RUSTC` if the compiler is not on your PATH. The app needs HTTPS or localhost to work offline; opening the HTML
as a file does not work.

## Where things are

- `src/*.ts`: the model, its rules and storage, with no page in them. `model.ts` holds the workspace and its checks,
  `storage.ts` the IndexedDB records, `sync.ts`, `conflicts.ts` and `merge.ts` how two devices' copies become one.
- `src/app/`: what is on screen. `src/app.ts` starts it.
- `src/hosted/` and `src/e2ee/`: the client side of Sync, and its encryption.
- `core/`: what Next chooses, what can be done now, and time arithmetic.
- `scripts/hosted-agent/`: what an AI agent runs to read and change tasks, with leave.
- `help/index.json`: what Help answers from, made from the guide at <https://task.andeye.com/docs/>.
- `tests/`: Node tests. Tests that need a browser or the service are not here.

## Publish your own

`npm run build:beta:release` makes `dist-beta/` for publishing. It needs `TASKANDEYE_SOURCE_ARCHIVE`, a gzip
`git archive` of the source it is built from, and `TASKANDEYE_SOURCE_COMMIT`, that commit's full hash, so that Source
code in About offers exactly what people are running. `TASKANDEYE_PUBLIC_REPO_URL` points its links at your repository.
Any static host that reads Cloudflare Pages style `_headers` can serve it.
