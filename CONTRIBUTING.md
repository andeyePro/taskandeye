# Contributing to Task&I

Thanks for looking. This repository holds the web app: the TypeScript interface, its Rust core
and the program an AI agent connects with.

## The short version

- Open an issue before a large change, so nobody builds the same thing twice.
- Run the checks below before you open a pull request. CI runs them too.
- Every change to behaviour comes with a test in the same commit.
- Add your name to `CONTRIBUTORS.md` in your first pull request, in your own commit.
- Everything you contribute is released under AGPL-3.0-only and, separately, licensed to
  andeye Ltd under `CLA.md`. Both are explained under **Licensing** below.

## What the project will and will not take

- **The open app stays usable.** It is fully usable on its own. Paid services are for things that
  cost money to run, such as hosted sync, not for withholding features from the open code.
- **Data you can leave with.** Changes must not make export, backup or restore lossier. If a stored
  format has to change, open an issue first; add to it rather than changing what is there.
- **Attribution is not decoration.** Every message, edit and decision says who, or which model, made
  it. Do not invent an author, model or time.
- **Privacy.** No analytics, and no network calls the user has not set up. Tokens, keys and real
  tasks never go in the repository or in fixtures.
- **AI-generated code.** Use whatever tools you like; much of this project is written with AI. You
  must understand what you submit and be able to answer for it. Point your agent at `AGENTS.md`.

## Checks

```sh
cd web
npm ci
npm run build && npm run build:hosted
npm run check
npm test
cargo test --manifest-path core/Cargo.toml
```

You need Node 22 or newer and a Rust toolchain with the `wasm32-unknown-unknown` target.

The service behind Sync is not here, and neither are the tests that need it or a browser. The
maintainers run those on every change before it is merged. For anything people see, say in the pull
request which browsers and devices you tried it on.

### House style

- Match the surrounding file: naming, structure and how much it comments.
- Comments explain why, not what.
- Words on screen are plain and short, in British spelling.

## Licensing: what you are agreeing to

Task&I is licensed under the GNU Affero General Public License, version 3 only
(**AGPL-3.0-only**, `LICENSE`). Copyright (C) 2026 andeye Ltd.

Contributions are additionally covered by the **andeye Contributor Licence Agreement** (`CLA.md`,
version 1.0). In plain terms: you keep your copyright, your contribution stays available under
AGPL-3.0-only and that cannot be taken back, and you additionally allow andeye Ltd to relicense it.
The numbered clauses in `CLA.md` are what actually binds; the summary at the top of that file is
friendly, not authoritative.

The CLA check runs on every pull request and will ask you to agree once, by posting the sign phrase
as a comment. Please read `CLA.md` before you do.

## Reporting a problem

Say your browser and device, the version from About, the steps, what you expected and what happened.
Use invented tasks, never your own. Report security problems privately, as `SECURITY.md` describes.
