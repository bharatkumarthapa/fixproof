# Lesson 5 — Measuring gateway quality

Open the local site and select **Measure gateway quality** on a network you manage or have permission to test. Leave DNS and HTTPS off. Press **Run checks**. The quality option replaces the single ping with five ICMP echo requests to the one eligible private IPv4 gateway. No background sampling runs. This measures the local path, not download speed or the whole internet.

## Trace the code

1. In network/view.js, checkPath selects a fixed route. server.js rejects custom targets and concurrent runs.
2. In diagnostics/network.js, investigate reads both route families and requires exactly one default IPv4 route with a gateway. The address stays inside the request.
3. In diagnostics/quality.js, sampleGateway checks that the gateway belongs to a directly connected private subnet. It runs the OS ping tool without a shell. The count is fixed at five and the process has a 12-second deadline.
4. parseEcho extracts round-trip times in milliseconds. Windows timeouts and missing Linux sequence numbers become null. Incomplete commands or unfamiliar output produce an unavailable result.
5. In network/quality.js, analyze computes statistics. The report stores the five observations, without IP addresses. network/validate.js checks imported samples and recomputes the statistics. Imported data is unsigned.
6. Select the quality option again and run a second check under comparable conditions. Open Reports and inspect the differences. A positive latency delta means replies took longer. Check that you are on the same network because gateway identity is omitted.

## Work through the numbers

For 2, 2, 1, 2, 2 ms, the sum is 9 ms. Divide by five replies for 1.8 ms mean round-trip time. All five returned, so observed loss is 0%. Absolute changes between neighboring replies are 0, 1, 1, 0 ms. Their mean is 0.5 ms. This is a simple round-trip variation statistic, not a one-way or RTP jitter measurement.

Now try 10, 12, missed, 20, 24. Only four replies have timings. The mean is 66 / 4 = 16.5 ms. One missed reply out of five is 20% observed loss. Only two adjacent pairs survived. Their absolute differences are 2 and 4, giving 3 ms jitter. Never substitute zero for a missing time or join observations across a gap.

If no replies arrive, latency and jitter are unavailable. If no two replies are adjacent, jitter is unavailable. A reading below 1 ms stays marked <1 in the raw samples. Mixed estimates use 0.5 ms for those samples and display an approximation symbol. Differences involving those estimates are suppressed.

## Limits

Each miss moves the result by 20 percentage points. Routers can deprioritize ICMP, and a late response may exceed the timeout. Five observations cannot establish a long-term loss rate or diagnose an ISP. Compare a repeat run during the symptom with an idle baseline and retry the affected task.

## Exercise

Run `node --test tests/quality.test.js`. Find the case with 2, missed, 5, missed, 1. Predict all three measurements before checking the code. You should obtain about 2.667 ms, 40% missed, and no jitter estimate because no replies are adjacent.
