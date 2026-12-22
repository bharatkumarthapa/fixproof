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

Every change to `main` goes through a pull request, including changes by the maintainer. Workflows from outside contributors require maintainer approval before they run.

FixProof currently has one maintainer. Independent feedback is welcome, and GitHub requires no approving reviews during this period. The maintainer reviews the final changes and merges manually. Self-review and automated checks do not count as independent approval.

The maintainer uses this checklist before merging.

- The branch is up to date with `main` and both Node.js 24 checks pass on Ubuntu and Windows.
- All review conversations are resolved.
- The final diff matches the stated scope. The pull request describes the tests run, any untested platforms and any security or privacy implications.

When a second trusted maintainer joins, restore the requirement for one independent approval and approval of the most recent push by someone other than its author.

For a new check, document its data source, required permissions, evidence fields, limitations, failure modes and manual verification steps. Keep checks read-only. Never turn untrusted guide content into executable instructions.

Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).
