# Lesson 3 — Can traffic get through?

A route tells the operating system where to send traffic. It cannot tell you whether anything answered. FixProof now records three separate observations. Each uses a different protocol.

## Follow one investigation

1. Start the site with `node server.js` and open http://127.0.0.1:4173/. Leave all optional checks off. Run a baseline. The adapter, address, routing and resolver checks read local configuration.
2. On a network you manage or have permission to test, select **Ping my gateway**. This sends one ICMP echo request to the detected private IPv4 next hop. A reply demonstrates a two-way exchange at that moment. Silence can mean filtering or loss. One sample cannot measure a packet-loss rate.
3. **Include a DNS lookup** asks the configured resolver for an IPv4 A record for example.com. A cached answer may work when general connectivity is unavailable.
4. **Verify HTTPS connectivity** includes the DNS step. The site can see your public IP. FixProof sends one HEAD request to the fixed site on port 443. It checks the certificate for example.com, requests headers and follows no redirects. A 2xx response verifies that one transaction. A non-2xx response still provides evidence of a secure connection.
5. To verify a manual change, select the same options again (consent resets after each run or navigation), run again and open Reports. Compare the last two readings. A dash indicates there was no comparable measurement. Retry the exact task that failed before concluding it is fixed.

## Interpret the evidence

| Gateway | DNS | HTTPS | Interpretation |
| --- | --- | --- | --- |
| Replied | Skipped | Skipped | Local exchange confirmed. Internet status is unknown. |
| No reply | Answered | Verified | The secure site responded despite the missing echo reply. |
| Replied | Timed out | No address | Local gateway responded. No HTTPS attempt was made because resolution failed. |
| Replied | Answered | TLS error | Review the clock, certificate trust and managed proxy settings. Keep verification enabled. |

## Read the implementation

- network/view.js maps the checkboxes to fixed paths. No hostname, IP or command comes from the browser.
- server.js checks the method, origin, host, custom header, request size and cooldown.
- diagnostics/routes.js passes the IPv4 next hop to a callback during parsing. diagnostics/network.js keeps it in that request only.
- diagnostics/connectivity.js accepts only a single RFC 1918 gateway on a directly connected IPv4 subnet with a prefix of /8 through /30. It excludes local, network and broadcast addresses. Multiple defaults, unsupported platforms and missing information yield explicit states. IPv6 ping and custom targets are outside this version.
- HTTPS uses one IPv4 answer, excludes private and special ranges and connects to that same address with example.com as its TLS server name. No certificate bypass, credentials, cookies, response bodies or redirects are needed. A proxy-only network or IPv6-only connection can fail this direct check even when the browser works.
- The gateway command has a 2.7 second deadline. DNS and HTTPS have separate 3 and 3.5 second deadlines. They run alongside the gateway path. Reports include statuses and timestamps, with raw addresses and native errors discarded.

## Exercise

Run `node --test tests/connectivity.test.js`. Find the test that combines a missing ping reply with a successful HTTPS response. Predict what the user should see if you change the fake HTTPS result from ok to tls. Use a scratch copy for the experiment. The tests supply synthetic responses and do not require external connectivity.
