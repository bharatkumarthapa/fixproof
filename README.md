# FixProof

Investigate a symptom, gather local evidence, try a manual step and measure again. The terminal runs real read-only checks. The website opens exported reports locally. The six interactive guides still use simulated results.

## Try a real check

Use Node.js 24 in the project folder on a computer you manage. No packages or administrator access required.

1. Run `node --test` to verify the code.
2. Run `node diagnostics/cli.js disk` to inspect capacity on the filesystem containing this folder.
3. To compare readings, run `node diagnostics/cli.js disk --verify --json > first.fixproof.json`. Choose an unused filename because redirection overwrites files. Press Enter when ready to measure again. No changes are required.
4. Run `node server.js` if the site is not running. Open http://127.0.0.1:4173/ and choose **Reports**. Select the JSON file. Use Ctrl+C to stop a server you started.

| Check | Measures | Limit |
| --- | --- | --- |
| addresses | Non-loopback IPv4 and IPv6 address counts | Includes virtual adapters. Does not test reachability. |
| disk | Available MiB and percentage | Applies to the current filesystem only. |
| memory | Linux MemAvailable and its share of MemTotal | Requires Linux procfs. WSL measures its Linux environment. |

Use any check name in place of disk. Add --json for structured output and --verify for an interactive second sample. Exit 0 means evidence collected, 1 unavailable and 2 incorrect usage. Review is a prompt to investigate. A completed measurement does not certify system health.

Reports include timestamps and capacity or address counts. Review before sharing. Keep private files out of Git using the .fixproof.json suffix. The browser discards imported data when leaving Reports. Files on disk remain until you remove them.

## Learn and contribute

- [First lesson and exercise](docs/lesson-01.md)
- [Architecture decision and threat model](docs/architecture.md)
- [Roadmap and verification record](docs/roadmap.md)

The original handoff lives in design/ and START-HERE.md. The app lives in src/. Add a trusted check in diagnostics/, register it explicitly in engine.js and add tests under tests/. Keep external recipes out of the executable code. License selection, contribution policy and public release are pending.
