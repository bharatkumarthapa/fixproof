# FixProof

Investigate a symptom, gather local evidence, try a manual step and measure again. The local web app runs read-only network checks and compares two readings. The terminal checks CPU, memory, disk space, uptime and address counts. The six interactive guides still use simulated results.

## Start a network investigation

Run `node server.js` on a trusted computer with Node.js 24. Open http://127.0.0.1:4173/ and choose **Run checks**. The default reads local settings and summarizes IPv4 and IPv6 default routes without contacting gateways. Linux needs iproute2 for routing information. Optional checks can ping the local gateway or contact example.com. HTTPS includes a DNS lookup. The resolver sees the query and the destination sees your public IP. Read the [connectivity walkthrough](docs/connectivity.md) before enabling these checks. Optional checks reset after each run or navigation. Select the same checks again after a manual change and open **Reports** to compare the last two readings. Export before leaving the page. Guides open in a new tab so your readings stay in the original tab. A single gateway ping and a five-ping sample are different tests. Compare like with like. Network reports use a separate JSON format from CLI reports.

The server listens only on this computer. Do not expose it through a proxy or use a shared host. Stop it with Ctrl+C. Read the [network design and exercise](docs/network.md) for details.

For latency, packet loss and jitter, enable **Measure gateway quality**. See the [worked example](docs/gateway-quality.md) for the five-ping method and its limits.

## Speed test

[Read the speed test lesson](docs/speed.md). The optional [local speed page](http://127.0.0.1:4173/speed/) can transfer 10 MB plus overhead with Cloudflare. A live run exposes connection metadata including your public IP. For private practice, run `node --test tests/speed.test.js` instead.

## Check system health

Run `node diagnostics/health.js` from a local directory on Windows or Linux. The command uses the Node.js async engine. It requires no administrator access and makes no external requests. Use a local filesystem because a network drive can contact its server.

| Reading | How to interpret it |
| --- | --- |
| CPU | Estimated busy percentage across logical processors over about one second. Repeat during a slowdown. |
| Memory | Available physical RAM on Windows or Linux MemAvailable, in MiB and percent. WSL reflects its Linux environment. |
| Disk | Available MiB and percentage on the filesystem containing the current directory. |
| Uptime | Time since the operating system started, displayed in days, hours, minutes and seconds. |

Below 10% available memory or disk space prompts review. CPU and uptime provide context without a pass or fail threshold. If a check is unavailable, the others still run. Exit codes are 0 for complete measurements, 1 for missing evidence, 2 for invalid arguments and 130 for cancellation with Ctrl+C.

Use `node diagnostics/health.js --verify` for a before-and-after comparison in the terminal. To open the same comparison in Reports, choose a new filename and run:

```sh
node diagnostics/health.js --verify --json > health.fixproof.json
```

1. Wait for the first readings, make your manual change, then press Enter. The prompt goes to the terminal and the JSON goes to the file.
2. Start `node server.js` and open [Reports](http://127.0.0.1:4173/#reports). Choose the file under **Open a saved report**.
3. Read changes as after minus before. A drop from 80% to 50% is −30 percentage points (pp). Repeat the original task to verify recovery.

For a restart, capture two files with `node diagnostics/health.js --json > before.fixproof.json` and then `node diagnostics/health.js --json > after.fixproof.json` after restarting. Use the same machine and folder. Select both files together. Reports orders snapshots by time. Clock changes and different hosts can make restart estimates misleading.

Files stay on your computer. Redirection overwrites an existing filename. Review timestamps, uptime and capacity before sharing. The viewer accepts up to 16 KiB per file.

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

The network interface lives in `network/`, the guide viewer in `src/`, and browser tests in `ci/`. Review the [network trust boundary](docs/network.md) before adding browser checks. Public release is paused.

## Learn and contribute

- [First lesson and exercise](docs/lesson-01.md)
- [Architecture decision and threat model](docs/architecture.md)
- [Roadmap and verification record](docs/roadmap.md)
- [How to contribute](CONTRIBUTING.md)
- [Report a security issue privately](SECURITY.md)

The original design lives in `design/`. The browser app lives in `src/`. To add a diagnostic, create a module in `diagnostics/`, register it in `diagnostics/engine.js` and add tests in `tests/`. Keep external recipes out of executable code.

## License

FixProof is licensed under the [Apache License 2.0](LICENSE).
