# Decision 002 — A local network investigation

The first design kept diagnostics in the terminal. This branch adds a fixed set of diagnostic routes for a browser on the same computer. Start the server only on a trusted workstation. FixProof invokes read-only system tools directly, without a shell. It accepts no user-supplied targets and requires no administrative rights. It never schedules background checks or applies fixes. Measurements include counts, route metrics and optional probe outcomes. See [the connectivity walkthrough](connectivity.md).

See the [architecture and threat model](architecture.md) for the full data flow, report lifetimes and remaining risks.

## Boundaries

- Bind to IPv4 loopback. Require the exact Host, browser Origin, a same-origin custom header and an empty POST body. Reject cross-origin preflights. Never enable CORS. Deny framing and inline scripts. The server serves a fixed list of files only.
- The local account, browser, bundled JavaScript and software running on this machine are trusted. Origin checks are not authentication against other local processes. Do not use this server on a shared host or expose it via a proxy.
- The default operation reads OS interface, default route and resolver metadata. Opt-in checks add a single local gateway echo request, a DNS query, or a DNS query followed by an HTTPS HEAD request to example.com. The resolver can see the query. No system DNS changes. A per-query resolver, one try, a deadline and a shared cooldown limit traffic.
- Strip adapter names, IP addresses, hardware addresses, raw answers and error messages before returning evidence. Keep the last two live readings in memory across Diagnostics and Reports. Leaving Reports discards the imported view. Reloading clears live readings. Export only on request. The browser viewer does not upload evidence.
- Counts can include VPNs and virtual adapters. Link-local addresses can work on a local network. A resolver may be a local stub. Neither a count nor one DNS result proves internet access. The separate [gateway quality check](gateway-quality.md) uses five pings to estimate short-term loss and jitter. Only the separate [speed page](speed.md) can start a bandwidth test, with fresh consent for each run.
- Threats outside this design include compromised dependencies, local malware, browser extensions and falsified OS data. Revisit authentication before expanding server privileges.

## Follow the code

1. In network/view.js find the click handler. No diagnostic request occurs before Run checks.
2. In server.js follow the allowlisted POST route to diagnostics/network.js.
3. In tests/network.test.js change the synthetic IPv4 address from 169.254.1.2 to 192.0.2.1. Predict which expectation changes. Restore the fixture after testing.
4. Compare a second run in the same tab. Counts can change when a VPN connects. Retry the original task before concluding that a problem is fixed.


## Lesson 2 — Reading default routes

1. Click **Run checks** with DNS lookup off. The browser requests a local reading. The server accepts no custom command or target.
2. In diagnostics/routes.js, readRoutes runs both IP families in parallel. Windows uses the system route.exe with print -4 or print -6. Linux uses ip -j -4 route show table main and the IPv6 equivalent. These fixed, read-only operations use execFile with no shell, an 1800 ms timeout per invocation and a 512 KiB output cap.
3. Look for 0.0.0.0 with a zero mask (IPv4) or ::/0 (IPv6). These prefixes match every address in their own family. A more specific route takes precedence. Windows persistent entries are excluded to avoid double-counting.
4. A gateway is the next router. On-link means the route has no separate gateway, as can happen on a tunnel. FixProof reports how many defaults use a gateway, the lowest reported metric and any tie. It discards raw addresses, interface names and routing output before sending data to the browser.
5. Compare metrics only for otherwise comparable routes within one family. Example: two IPv4 defaults have metrics 10 and 35. The lower value normally has priority. A specific route for a VPN destination can still take precedence. Metrics are costs, not milliseconds.
6. Run again and open Reports. A higher or lower count alone does not establish a fix. The same count and metric can hide a gateway change because reports omit gateway identities. Reproduce the original symptom.

### Limits and practice

A missing default differs from unavailable evidence. Unsupported platforms, missing iproute2, unfamiliar output, indirect multipath entries and failed reads can return unavailable. The Linux reader covers the main table only. Policy rules, VPN split routes and per-destination route selection require further analysis. The route reader sends no traffic to the gateway. The separate echo check requires opt-in.

Run node --test tests/routes.test.js. In the first fixture, predict what happens if both defaults use 35. The tie count should rise to two while the more-specific route with metric 1 remains excluded. Try it in a scratch copy and update the expectation before rerunning. No real routing changes are needed.
