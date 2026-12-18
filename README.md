# FixProof

Investigate a symptom, gather local evidence, try a manual step and measure again. The local web app runs read-only network checks and compares two readings. The terminal measures disk space, address counts and Linux memory. The six interactive guides still use simulated results.

## Start a network investigation

Run `node server.js` on a trusted computer with Node.js 24. Open http://127.0.0.1:4173/ and choose **Run checks**. The default reads local settings and summarizes IPv4 and IPv6 default routes without contacting gateways. Linux needs iproute2 for routing information. Optional checks can ping the local gateway or contact example.com. HTTPS includes a DNS lookup. The resolver sees the query and the destination sees your public IP. Read the [connectivity walkthrough](docs/connectivity.md) before enabling these checks. Optional checks reset after each run or navigation. Select the same checks again after a manual change and open **Reports** to compare the last two readings. Export before leaving the page. Guides open in a new tab so your readings stay in the original tab. A single gateway ping and a five-ping sample are different tests. Compare like with like. Network reports use a separate JSON format from CLI reports.

The server listens only on this computer. Do not expose it through a proxy or use a shared host. Stop it with Ctrl+C. Read the [network design and exercise](docs/network.md) for details.

For latency, packet loss and jitter, enable **Measure gateway quality**. See the [worked example](docs/gateway-quality.md) for the five-ping method and its limits.

## Speed test

[Read the speed test lesson](docs/speed.md). The optional [local speed page](http://127.0.0.1:4173/speed/) can transfer 10 MB plus overhead with Cloudflare. A live run exposes connection metadata including your public IP. For private practice, run `node --test tests/speed.test.js` instead.

## Try a terminal check

Use Node.js 24 in the project folder on a computer you manage. No packages or administrator access required.

1. Run `node --test` to verify the code.
2. Run `node diagnostics/cli.js disk` to inspect capacity on the filesystem containing this folder.
3. To compare readings, run `node diagnostics/cli.js disk --verify --json > first.fixproof.json`. Choose an unused filename because redirection overwrites files. Press Enter when ready to measure again. No changes are required.
4. Run `node server.js` if the site is not running. Open http://127.0.0.1:4173/guides/#reports for CLI reports. Select the JSON file. Use Ctrl+C to stop a server you started.

| Check | Measures | Limit |
| --- | --- | --- |
| addresses | Non-loopback IPv4 and IPv6 address counts | Includes virtual adapters. Does not test reachability. |
| disk | Available MiB and percentage | Applies to the current filesystem only. |
| memory | Linux MemAvailable and its share of MemTotal | Requires Linux procfs. WSL measures its Linux environment. |

Use any check name in place of disk. Add --json for structured output and --verify for an interactive second sample. Exit 0 means evidence collected, 1 unavailable and 2 incorrect usage. Review is a prompt to investigate. A completed measurement does not certify system health.

Reports include timestamps and capacity or address counts. Review before sharing. Keep private files out of Git using the .fixproof.json suffix. The browser discards imported data when leaving Reports. Files on disk remain until you remove them.

## Regression checks

Run `node --test` for the local suite. Use `node --test tests/review.test.js` for the engineering review cases. No live internet test runs.

Browser tests use a separate locked development dependency in ci/. On a fresh machine, setup requires network access for the tooling. Run `npm ci --prefix ci --ignore-scripts --no-audit --no-fund`, then `node ci/node_modules/playwright-core/cli.js install chromium` if needed, and `node ci/browser.cjs`. CI uses Chrome on the Ubuntu runner. The browser checks use stubbed diagnostics and intercept external transfers. Production has no new runtime dependency.

## Learn and contribute

- [First lesson and exercise](docs/lesson-01.md)
- [Architecture decision and threat model](docs/architecture.md)
- [Roadmap and verification record](docs/roadmap.md)

The original design lives in `design/`. The network UI lives in `network/`, guides in `src/`, read-only collectors in `diagnostics/` and browser checks in `ci/`. Add a trusted check in diagnostics/, register it explicitly in engine.js and add tests under tests/. Keep external recipes out of the executable code. Apache-2.0 was selected. The license and contribution documents are on the separate open-source preparation branch pending integration. Public release is paused.
