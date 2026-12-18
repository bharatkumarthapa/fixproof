# Lesson 6 — Download and upload speed

## Practice privately

Run `node --test tests/speed.test.js` from the project folder. The integration test redirects all transfer requests to a server listening on 127.0.0.1. The bytes stay on your computer. The clock in that test advances by a fixed amount so you can check the math. Those speeds are examples, not measurements of your broadband service.

## Follow one test

1. Open the speed page. Opening it does not start a transfer. A live run requires consent every time. Cloudflare can observe the connection IP, timing and ordinary browser request metadata. If you want to keep the test local, leave consent unchecked and use the command above.
2. In network/speed.js, plan defines a 100,000-byte warm-up. We discard its timing so the first connection setup has less effect on the download samples.
3. Download three 2,000,000-byte payloads. The timer stops after the browser reads the full response. Short or oversized responses fail the test.
4. Upload three 1,300,000-byte payloads. The browser generates random bytes before timing each POST. No file picker, reports or device measurements are used. The timer includes waiting for the HTTP response.
5. Convert to decimal megabits per second. Multiply bytes by 8, then divide by elapsed milliseconds times 1,000. A 2,000,000-byte download in 250 ms gives 64 Mbps. A 1,300,000-byte upload in 400 ms gives 26 Mbps.
6. Sort each group of three separately. The middle result is the median. For 61, 110 and 64 Mbps, the median is 64 Mbps. Compare runs under similar conditions. Pause other downloads and keep the same Wi-Fi location.
7. Completed runs stay in memory, limited to the last two. An optional JSON export includes timestamps, byte counts, durations and rates. Clearing results does not delete exported files.

## Limits and controls

Live tests use the [Cloudflare measurement endpoints](https://github.com/cloudflare/speedtest). This is FixProof's own short, sequential HTTP test. It includes request overhead and can underestimate high-speed connections. It does not identify a bottleneck or measure the maximum capacity of a line.

Upload rates are estimates based on requested payload size. Only an empty or OK response is accepted, never an HTML error page. These responses do not independently verify the received byte count. Unsupported responses fail closed.

The planned payload is 10 MB, plus protocol overhead. There are no automatic retries. Requests omit credentials and referrers, reject redirects, and have a 15-second deadline each and 75 seconds overall. Stop aborts the ongoing request and discards partial readings. It cannot undo bytes already sent. Network diagnostics and the guide viewer do not have permission to contact these measurement endpoints.

## Exercise

Change only the example numbers on paper. A 2 MB download took 500 ms instead of 250 ms. Predict whether the rate doubles or halves, then check your answer with the formula.
