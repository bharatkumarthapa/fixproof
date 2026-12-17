# Contributing to FixProof

Start with a small, reproducible example. Explain what you expected, what you observed, and which operating system and Node.js version you used. Replace real logs and identifiers with synthetic examples.

## Test locally

1. Fork the repository, clone your fork and create a topic branch.
2. Use Node.js 24. Run `node --test` before editing. The project has no external runtime dependencies.
3. Add a regression test for the behavior you are changing. Run the tests again.
4. For UI changes, run `node server.js` and check keyboard navigation, light and dark themes and a narrow viewport.
5. Stage only the intended files with `git add <file>`. Review `git diff --staged` before committing. Exclude diagnostic exports, personal details, credentials and machine-specific paths.
6. Push the topic branch to your fork and open a pull request targeting `main`. Include the reason for the change, tests performed and any untested platforms.

## Review

Outside workflows require maintainer approval before execution. A merge requires both operating system checks to pass, review conversations to be resolved and independent approval from an eligible reviewer. New commits require fresh approval. Contributors cannot approve their own change.

For a new check, document its data source, required permissions, evidence fields, limitations, failure modes and manual verification steps. Keep checks read-only. Never turn untrusted guide content into executable instructions.

Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).
