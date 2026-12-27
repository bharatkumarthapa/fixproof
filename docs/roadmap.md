# Engineering roadmap

Each milestone needs a reproducible example, tests, a decision note, limitations and a review of permissions. Use the evidence below to distinguish work completed from plans.

| Stage | Outcome to demonstrate | Skills |
| --- | --- | --- |
| 1. Networking and Linux | Local address inventory, storage and Linux memory checks with before/after reports | OS APIs, IP families, test design |
| 2. Networking and systems | Explain resolver and gateway configuration, service status, permissions, logs, packages, containers and resource pressure. Test Windows, WSL and Linux separately. | Network and Linux engineering |
| 3. Cybersecurity | Review authorized local SSH and firewall configuration, certificate validity, redacted logs and advisory context. Link each recommendation to verifiable evidence. | Defensive security and analysis |
| 4. Cloud | Begin with sanitized offline configuration examples. Review identity, storage, exposure, VM and container policies. Assess AWS, Azure, GCP and Oracle Cloud individually before adding opt-in read-only integrations. | Cloud security and least privilege |
| Ongoing | Reproducible builds, human review, CI, private reporting, contribution examples and regression tests | DevSecOps and maintainership |

Future connectivity, TCP, DNS, VPN, loss and latency probes need an explicit authorized scope, bounded time and a separate safety review. No automatic infrastructure changes.

## Initial CLI and guide verification, 18 December 2026

Windows and Node 24.18.1. Ran the network and disk checks locally. A paired disk measurement with no intervention reported no measured change. Windows returned unavailable for Linux memory. Linux memory parsing was exercised with fixtures only. No native Linux or WSL runtime result claimed.

Ran node --test with 18 passing tests. Tested Chromium at 1280 and 320 CSS pixels with single and paired reports, invalid JSON structure, clearing, search, theme switching and horizontal overflow checks. Browser checks were run locally outside the project test suite. No cross-browser or accessibility certification. A public release requires license approval and contribution safeguards.

This milestone used AI assistance for implementation and testing. Keep a separate record of maintainer experiments and independent review.

## Local networking integration, 18 December 2026

The [current architecture and threat model](architecture.md) covers the loopback server, optional network checks, local reports and browser speed test. The local networking build passed 76 Node tests and the separate Chromium suite on Windows. The suite used simulated probes, route fixtures and loopback transfers. The live speed provider, native Linux networking and hosted CI for the combined changes remain unverified.

The earlier open-source documentation PR has its own CI results. Those checks cover a different commit. Independent review and public release remain pending.
