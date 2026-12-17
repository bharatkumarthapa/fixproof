# Decision 001 — Local evidence before integrations

Accepted for the first implementation. Run trusted Node.js modules in a separate command-line process. The browser keeps its sample data. There is no bridge from the browser to operating system calls. Node 24 already runs the project and provides all three read APIs. This avoids adding a runtime or a privileged service. The tradeoff is that a user currently needs a terminal.

## Threat model before implementation

Protect local identifiers, user files and system availability. Assume a person can supply arbitrary arguments, a future guide could be malicious, and an exported report could be shared publicly. Trust the local OS, Node installation and reviewed source code. A compromised host can falsify evidence.

| Risk | Boundary and check |
| --- | --- |
| A guide triggers system actions | Only a terminal invocation selects a fixed check. Never evaluate a recipe, load a plug-in dynamically or accept a target. Test unknown names and extra arguments. |
| Reports disclose private data | Reduce interface records to family counts. Emit only numeric measurements, fixed text and time. Discard native error messages. Test with synthetic identifiers and failures. |
| Misleading green results | Distinguish unavailable evidence from low headroom. Compare the same check in one process. Never infer connectivity or causation from a snapshot. |
| Unwanted writes or traffic | No shell, network client, telemetry, elevation or automatic fix. Output goes to the terminal. Run from a local filesystem only. A network-mounted working directory could contact a file server. |
| Resource exhaustion | One or two sequential samples. Fixed Linux memory source. Native filesystem calls can stall on unhealthy mounts. No background polling. Use a separate bounded worker before adding remote or slow checks. |

Before accepting a new check, review data sources, consent, failure behavior, report fields, platform limitations and regression tests. An allowlist controls selection but cannot sandbox malicious code committed to the project. Review contributions as executable code. No remote targets or cloud access in this milestone.
## Report reader

The CLI emits fixproof/1 JSON. A user explicitly selects a local file up to 16 KiB. The browser validates numeric ranges, check identity, status and timestamp order, discards supplied prose and computes deltas. Text is inserted with textContent. The format has no signature or device identity. Files are untrusted observations. Only compare samples from the same run. The local server allowlist excludes reports and diagnostics. The UI still uses trusted HTML templates for bundled examples. External recipes require schema validation and safe rendering first.
