# FixProof architecture and threat model

**Deployment boundary.** Run the Node.js 24 server on a trusted, single-user workstation. It listens on `127.0.0.1:4173` and can read information from that machine. Keep it off public hosts, shared machines, tunnels and reverse proxies. A public documentation site can explain the checks using synthetic examples. It must never call a visitor's local diagnostic service.

## Decisions and data flow

**Decision 001 — Keep system checks in the terminal.** The first version collected address counts, disk capacity and Linux memory through the CLI. That interface remains available. The browser can read an exported CLI report without running its check.

**[Decision 002 — Add local network diagnostics](network.md).** A browser on the same computer can now request a limited set of network operations from Node. This removes the need to export a file for every comparison. It also creates a local HTTP boundary that the original design did not have.

**Decision 003 — Register terminal checks in JavaScript.** The built-in list in `diagnostics/engine.js` binds each name to a synchronous collector and validators for its numeric evidence. The CLI derives its usage message from that list. The runner in `diagnostics/runner.js` never imports a path supplied by a user or report. Collectors run with the current user's permissions and must be reviewed as executable code. Keep network operations behind the separate consent controls.

To add a local check, write a collector that returns `attention`, `evidence`, `explanation` and `action`. Register only non-sensitive numeric fields. Test the collector with simulated inputs and check that failures return `unavailable` without raw OS errors. The runner compares only complete, valid readings of the same check. Adding a new report type also requires explicit support in the guide viewer and a report compatibility test.

**Decision 004 — Bound asynchronous local checks.** JavaScript callers can use `runBatch(['disk', 'memory'], { signal })` from `diagnostics/engine.js`. The CLI retains its synchronous interface. The terminal and networking checks use separate registries. Only reviewed collectors belong in either registry. The async runner never accepts a command, path or target from its caller.

Each engine accepts one batch at a time and checks every name before starting. It runs two checks at once by default (configurable from one to eight). The five-second default timeout applies to each running check. Queue time is excluded. Results follow request order. A failed reader produces an unavailable reading and other readers continue.

Pass an AbortController's signal to cancel active and queued work. Completed readings remain available. Interrupted readings have null evidence and a reason of `timeout` or `cancelled`. The runner never forwards the caller's abort message. Collectors must observe their signal and release resources. JavaScript timers cannot interrupt blocking code. A pending disk filesystem request can outlive a timeout, so its slot remains occupied until it settles. If every slot is still occupied by stopping work, the engine marks remaining checks `capacity` instead of starting more. Retry those checks later.

**Decision 005 — Schedule network work in two independent jobs.** The server still maps nine fixed POST routes to explicit choices. The network adapter shares the scheduler in `diagnostics/async-runner.js` with system checks and keeps its own two slots and `fixproof/network/1` format. Each slot covers a sequence of operations. Route discovery still reads IPv4 and IPv6 in parallel inside one job.

The local job reads routes before any requested gateway probe. Five samples replace a single ping. Only an explicit DNS or HTTPS choice schedules the other job. HTTPS requires a successful lookup. The usual job budget is 7.5 seconds. Route discovery plus five samples gets 14.5 seconds. These limits leave time for the existing browser deadlines. Individual operations retain their shorter timeouts.

Closing the HTTP response early signals both jobs to stop and prevents later steps. Cancellation cannot recall traffic already sent. Failed follow-up checks preserve completed route and DNS evidence. Addresses stay inside the jobs. The speed test remains a separate browser operation with its own consent control.

**Decision 006 — Collect system health in the terminal.** `diagnostics/health.js` requests CPU, memory, disk and uptime from the async registry. Two slots and the five-second per-check deadline apply. A one-second CPU sample runs alongside the shorter checks. The synchronous single-check memory command retains its Linux-only contract. The health command reads Windows memory through Node's OS API and Linux memory through procfs. Both paths report MiB and percent available.

The CPU reader calculates the busy fraction from the differences between two sets of logical CPU counters. It rejects a changed processor count, decreasing counters and intervals with no elapsed ticks. Windows uses user, system and idle time. Linux also counts nice and IRQ time. The result is an estimate from Node's counters. It may differ from task managers or container quotas. A high sample alone does not establish a sustained problem.

Only numeric evidence, timestamps and fixed guidance are included. The snapshot excludes processor models, filesystem paths, hostnames, process lists and raw OS errors. Capacity and uptime can still reveal details about a device. The terminal prints the snapshot without storing or uploading it. No new server endpoint or browser permission is needed.

**Decision 007 — Compare system health from local files.** The command and Reports share `health-report.js`. The server only serves that JavaScript file. It adds no endpoint for reading the host. The viewer accepts one health snapshot, one verified pair or two separate snapshots. It validates each set of four measurements, reconstructs numeric fields and ignores imported guidance and calculated changes. Two snapshots are sorted by time and must not overlap. A paired file must already be chronological.

A lower uptime or uptime shorter than the elapsed interval (allowing two seconds for rounding) suggests a possible restart. The report has no machine identifier and cannot prove a restart or that two files came from the same system. Uptime is separate from the resource change count. Missing readings stay unavailable. Navigation and dismissal discard imported data from the view.

```text
Terminal ──► diagnostics/cli.js ──► diagnostics/engine.js ──► diagnostics/runner.js ──► local OS
    └── optional JSON file ──► guide report viewer

Browser on the workstation
    ├── /           ──► fixed POST routes ──► server.js ──► diagnostics/network.js
    │                                             ├── local adapter, route and resolver data
    │                                             └── optional gateway, DNS and HTTPS checks
    ├── /guides/    ──► sample guides and CLI report viewer
    └── /speed/     ──► optional browser transfers directly to Cloudflare
```

The server supplies all three pages from an explicit file list. The arrows show what happens after the pages load. Opening a page does not start a diagnostic. FixProof offers manual troubleshooting steps and leaves configuration changes to the user.

## What leaves the device

| User action | Work performed | Exposure and limits |
| --- | --- | --- |
| Run a terminal check | Read address counts, the current filesystem or Linux `/proc/meminfo` | Use a local directory. A network mount can contact a file server or stall. |
| Run checks with options off | Inspect interfaces, default routes and configured resolver count | Local browser and Node exchange a summary over loopback. No gateway or internet probe is requested. |
| Ping the gateway or measure quality | Send one or five IPv4 echo requests to a qualifying gateway | The gateway observes traffic from this machine. Only test authorized networks. Five pings are a short sample. |
| Include DNS | Query an IPv4 address for `example.com` | The configured resolver can observe the name. A cached response can succeed during an outage. |
| Verify HTTPS | Resolve the name, filter the first address and send a TLS-verified HEAD request | The destination can observe the public IP and request metadata. No redirect is followed. One response establishes evidence for that transaction only. |
| Start a speed test | Transfer a planned 10 MB plus overhead directly between the browser and Cloudflare | Cloudflare sees connection metadata. Uploads use generated bytes. Stop cancels remaining work but cannot recall sent bytes. |

Optional network selections reset after each run and on navigation. Speed testing has a separate consent control. These controls express the user's choice in the interface. A local process can construct its own requests.

## Threats, controls and remaining risks

Protect identifiers, diagnostic evidence, network capacity, system availability and the integrity of before-and-after comparisons. Trust the local OS, Node runtime, browser and reviewed application code. Treat imported files, remote responses and contributed changes as untrusted.

| Threat | Current control | Remaining risk or review trigger |
| --- | --- | --- |
| An unrelated website requests a local operation | The server checks Host, Origin, a custom header and an empty POST body. It rejects unknown paths and preflights. Page policies restrict connections and framing. | Local software can supply headers. A compromised browser, extension or trusted script may act as the user. Reassess authentication and isolation before adding privileges or users. |
| A request selects a command or arbitrary target | The server maps fixed paths to flags. Route and ping collectors invoke fixed executables with argument arrays, no shell and bounded output. Gateway checks require a single IPv4 default with a private next hop on an eligible local subnet. HTTPS uses a filtered address and verifies the fixed server name. | The OS, routing data and resolver influence destinations. VPNs and policy routing can change actual paths. Address filters cannot establish ownership. |
| Repeated requests consume resources | The server permits one diagnostic at a time with a one-second interval between starts. Collectors have deadlines. The speed page uses 15-second request and 75-second overall deadlines. | The server cooldown does not govern direct browser transfers. Multiple tabs can consume bandwidth. Browser navigation does not guarantee a started server operation stops immediately. |
| A report discloses local identifiers or injects content | Collectors drop raw addresses, adapter names and native errors. Readers limit files to 16 KiB, validate supported fields and render evidence as text. Imported instructions are ignored. | Counts, timestamps and timings can still identify activity. Review exports before sharing. Clearing a page leaves downloaded files intact. |
| A guide or contribution changes what executes | Bundled guides use validated fields and text slots. Guide pages disallow network connections through their page policy. CI requests read-only repository contents and tests browser behavior separately. | JavaScript modules and workflow changes are executable code. Schema checks cannot sandbox a malicious module. Review dependencies, workflows and new collectors before execution. |
| A failed tool or forged report suggests a false diagnosis | Show unavailable evidence separately from skipped tests and missing replies. Recompute sample statistics, distinguish different test methods and show combined observations. | Reports are unsigned. A plausible file can be fabricated. Gateway identity is omitted. Repeat the original task under comparable conditions before claiming recovery. |

## Evidence lifetime

| Format | Reader or producer | Lifetime |
| --- | --- | --- |
| `fixproof/health/1` | Terminal and Reports | Four readings. Uptime is in seconds. |
| `fixproof/health/2` | Terminal and Reports | Before and after arrays, each containing four readings. |
| `fixproof/1` | CLI and guide report viewer | One sample or a before/after pair. The user chooses whether to redirect output to disk. |
| `fixproof/network/1` | Network reports | The tab keeps up to two live readings. Clearing or reloading removes them. Leaving Reports discards imported evidence and invalidates pending file reads. |
| `fixproof/speed/1` | Speed page export | The page retains the last two completed tests in memory. It discards incomplete runs. There is no speed-file importer. |

Appearance preferences can persist in local storage. Diagnostic histories are held in page memory. Browser and OS recovery features remain outside the application's control.

### Returning from Speed Test

A normal Speed Test click opens an isolated tab with a random channel name in the URL fragment. The speed page removes the fragment and keeps the name in its tab history for reloads. A same-origin BroadcastChannel carries only the navigation request and acknowledgement. Readings, imported files and consent stay in their own tabs. The name expires when the original page unloads. Browsers may require switching tabs manually. Opening the speed page directly or using browser shortcuts opens a standalone page.

## Verify a change locally

1. Run `node --test` from the repository root. Inspect `tests/network.test.js` for request restrictions and redaction, `tests/routes.test.js` for route selection and `tests/connectivity.test.js` for fixed destinations.
2. Check `tests/quality.test.js` and `tests/review.test.js` for missing evidence, inconsistent reports and mixed outcomes. The speed integration test redirects requests to loopback.
3. With the [browser test tools](../README.md#regression-checks) installed, run `node ci/browser.cjs`. It stubs diagnostics, intercepts transfers and exercises consent, navigation, delayed imports and cancellation.
4. For each proposed operation, record the data source, privileges, outbound destinations, consent, time and size limits, failure states, retained fields and regression cases. Document any new trust boundary before enabling it.

See the [gateway lesson](gateway-quality.md), [connectivity walkthrough](connectivity.md), [speed method](speed.md) and [private reporting instructions](https://github.com/bharatkumarthapa/fixproof/blob/main/SECURITY.md).
