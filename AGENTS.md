# AGENTS.md

Instructions for an AI coding agent working on Task&I for a contributor. If you are a person, read
`CONTRIBUTING.md` instead.

This repository is the web app: `web/` holds a TypeScript interface, a Rust core compiled to
WebAssembly and the agent's command line. Two devices must always reach the same result from the
same changes, so a subtle change to a stored format or a merge rule can lose people's work. Most of
what the app does on screen can only be judged by a person using it.

## Process

`CONTRIBUTING.md` says what the project will take, the test rule, house style and licensing. Follow
it. Every pull request is checked against the CLA (`CLA.md`); your user agrees to it, not you.

## Checks, and reporting them

Before you hand anything over, in `web/`: `npm ci`, `npm run build && npm run build:hosted`,
`npm run check`, `npm test` and `cargo test --manifest-path core/Cargo.toml`. Go by each command's
exit code; piping through `tail` or `head` hides it.

Every pull request says:

- **What changed and why**, in one or two sentences, and the issue it fixes.
- **What it does:** a short list of the changes in behaviour.
- **Developed with:** your harness and model.
- **Checks run:** one line for each command, with its result.
- **What was tested by a person:** device and browser.
- **Not tested:** say it plainly.

## Rules that are easy to break

- **Do not edit a fixture to make a test pass.** The files under `web/tests/fixtures/`
  pin results that other devices rely on.
- **A stored field is only ever added**, never changed or reused, and an older build must still open
  the workspace.
- **Do not invent an author, model or time** for text you did not write.
- **No secrets, and no one's real tasks**, in code, fixtures or logs. Use invented data.
- **No analytics**, and no network call the user has not set up.

## What gets a pull request turned down

- **Noise in the diff:** comments that restate the line below, checks for what cannot happen, a
  helper used once.
- **Anything odd:** unused variables, a pattern that appears nowhere else.
- **A contributor who cannot answer for the code.** Explain every change to your user in plain terms
  first: what it does, why, and what breaks without it.
- **Personal or machine detail:** addresses, hostnames, user names, home paths, or pictures of
  someone's real tasks.
