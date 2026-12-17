# Lesson 1 — How much disk space can I actually use?

Open PowerShell in the project folder. Predict the result before running each command.

## 1. Observe

Run `node diagnostics/cli.js disk`. Node runs a JavaScript file outside the browser. The final word selects one of three functions in the registry in diagnostics/engine.js. Try replacing disk with banana. The parser rejects that name before reading the system.

## 2. Follow the calculation

Open diagnostics/disk.js. The function accepts a reader. Normally it uses Node's statfsSync. The dot means the current working directory. This call reads filesystem statistics without listing your files.

- blocks counts all allocation units on this filesystem.
- bavail counts blocks available to an ordinary user. Some blocks may be reserved.
- bsize gives bytes per block. There are 1,048,576 bytes per MiB.

Suppose a tiny test filesystem has 100 blocks of 1 MiB each and 9 available. Then 9 × 1 MiB gives 9 MiB and 9 / 100 gives 9%. The condition `bavail * 10n < blocks` checks for less than 10% without rounding. The n means JavaScript uses exact integers for large counts. The threshold is a heuristic. Your actual task might need only 1 MiB.

## 3. Prove it without filling your drive

Open tests/diagnostics.test.js. Find the disk boundary test. The test supplies a fake reader so it can create a 9% case without touching storage.

Before looking at the assertion, predict what happens with 10 available blocks. Run the test with

```powershell
node --test --test-name-pattern="Disk uses" tests/diagnostics.test.js
```

Exercise: add `assert.equal(check(0n).attention, true);` inside that test. Run it again. Explain why using <= would change the result for 10 blocks. If you can explain this boundary, you understand how this policy works.

## 4. Verify

Run the comparison command in README.md and press Enter without changing anything. Inspect the JSON with `Get-Content .\first.fixproof.json`. The CLI takes two samples in one process. A delta equals after minus before. An increase from 9% to 12% is 3 percentage points. Background activity can change a measurement.

Open Reports and select the file. In src/reports.js, readReport checks the format and measurements. The browser calculates changes itself and displays text with textContent. It ignores advice in imported files because someone could have edited them. A well-formed file can still contain made-up numbers.

## 5. Explain the result

Write down the symptom, what you measured, the units, what changed and whether you reproduced the original problem. Distinguish a threshold crossing from a successful fix. For a portfolio, describe only tests you personally ran and credit assistance.
