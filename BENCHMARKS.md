# NØA measurements

## 0.8 · Claude Opus 5.5 on 100 integer problems

With the direct prompt (B), **NØA used 708 fewer API tokens and cost USD 0.001280 more than Python**. With the standard prompt (A), NØA used 44 more API tokens. Both languages passed all 600 examples on both attempts. Across both trials, NØA saved 3.69% of API tokens (17,319 versus 17,983) and cost 9.86% more (USD 0.182508 versus 0.166124). The combined estimate was USD 0.348632.

| Measure | A · NØA | A · Python | B · NØA | B · Python |
| --- | ---: | ---: | ---: | ---: |
| Input tokens | 5,159 | 6,048 | 5,083 | 6,048 |
| Output tokens | 3,808 | 2,875 | 3,269 | 3,012 |
| Total API tokens | 8,967 | 8,923 | 8,352 | 9,060 |
| Raw bodies only, o200k_base | 927 | 1,611 | 839 | 1,613 |
| Estimated cost, USD | 0.096796 | 0.081692 | 0.085712 | 0.084432 |
| Cumulative API time, seconds | 37.04 | 27.36 | 33.22 | 27.95 |
| First-pass solutions | 100/100 | 100/100 | 100/100 | 100/100 |
| Correct examples | 600/600 | 600/600 | 600/600 | 600/600 |
| Warm execution, ns | 22.11 | 184.95 | 20.37 | 194.07 |
| Cold execution, ms | 0.83 | 31.35 | 0.77 | 31.11 |

[Task generator and oracles](benchmarks/agent-100/suite.py) · [Aggregates and 40 usage records](benchmarks/agent-100/results-0.8.json) · [Syntax guides](stdlib.js)

### What the agent wrote

We used the same 100 statements and 600 test cases as 0.7. The host supplied the three-parameter wrapper for each body in both languages. In NØA, `#` activates implicit inputs and digit reductions. Both guides selected hints from the statements. A used `node cli.js guide task.txt`. We inspected A and then used `node cli.js guide task.txt --terse` in B. This explicitly asks the model to omit `return` and use shorter forms. It emitted `return` in 30 bodies in A and zero in B. Python prompts stayed identical.

As a separate local experiment, we passed each saved NØA body through `pack` with an o200k_base scorer. A fell from 927 to 809 tokens and B from 839 to 794. The scorer excludes the host-supplied prefix. Each candidate preserved all six VM results and the exact optimized PE32+ and ELF64 images. These potential savings apply to a future reuse of that code. All scores, API costs and execution times above are for the raw replies.

### Measurement notes

- The model was `claude-opus-5-5` with low effort and a 2,200-token output cap. Each trial involved one request per language per group of ten tasks. The first language alternated by group. The model received no tests, feedback, or second attempts on individual tasks. Every body had to pass all six examples. No automatic repair was required.
- The API reported 965 fewer input tokens and 257 more output tokens for NØA in B. At [the standard rates](https://platform.claude.com/docs/en/models/opus-5-5/overview) of USD 4 per million input tokens and USD 20 per million output tokens, the input saving was USD 0.003860 and the extra output cost USD 0.005140. No cache tokens were reported. Code counts use a different tokenizer from API billing.
- Each trial ran three times inside offline Linux x86-64 containers on one logical CPU of an Intel Core Ultra 9 185H. Direct O2 ELF64 and CPython 3.13.18 (`-I -S`) used the same inputs. Warm timing includes loop, function call and result comparison. We averaged six per-input medians over seven adaptive samples each. Cold timing takes the median of six process launches including argument parsing and output. Compilation is excluded.
- Per-task medians across the three passes were aggregated over 100 tasks. The medians of individual Python/NØA time ratios were 11.92× warm and 37.08× cold for A, 12.96× warm and 38.77× cold for B. Process startup and timing overhead matter at this scale. Compare languages within a trial since host load varies.
- This is a known integer suite that informed language development. Python could use selected built-ins and comprehensions without imports. NØA offers built-in math and reductions. These choices, changing model outputs and prompt lengths all influence the results. NØA used fewer API tokens in five of ten batches in A and six of ten in B. This is exploratory evidence on a narrow workload.

## 0.7 · Claude Opus 5.5 on 100 integer problems

One model generated both languages in each trial. **The shorter NØA guide saved 210 API tokens across 100 problems in trial B.** The full guide in A used 75 extra tokens. Output tokens cost five times as much as input tokens at the rates used here, so both trials cost more for NØA. Combined, the difference was 135 fewer tokens for NØA out of 17,909 for Python (0.75%). Two trials on one known suite cannot establish a general advantage.

| Measure | A · NØA | A · Python | B · NØA | B · Python |
| --- | ---: | ---: | ---: | ---: |
| Input tokens | 5,978 | 6,048 | 5,398 | 6,048 |
| Output tokens | 3,106 | 2,961 | 3,292 | 2,852 |
| Total API tokens | 9,084 | 9,009 | 8,690 | 8,900 |
| Function bodies only, o200k_base | 989 | 1,606 | 1,041 | 1,494 |
| Estimated cost, USD | 0.086032 | 0.083412 | 0.087432 | 0.081232 |
| Cumulative API time, seconds | 32.19 | 28.64 | 33.96 | 27.84 |
| First-pass solutions | 99/100 | 100/100 | 99/100 | 100/100 |
| Correct examples | 599/600 | 600/600 | 599/600 | 600/600 |
| Warm execution, ns | 14.03 | 103.16 | 12.23 | 98.85 |
| Cold execution, ms | 0.57 | 18.17 | 0.59 | 18.37 |

[Task generator and oracles](benchmarks/agent-100/suite.py) · [Aggregates and all 40 usage records](benchmarks/agent-100/results.json) · [Guide selection](stdlib.js)

### What changed

Version 0.6 originally solved 76 tasks. It rejected a separator after a block on 24 others. The 0.7 VM ran all 100 original NØA bodies unchanged and passed 600 cases. That replay is separate from the newly generated solutions above.

All 200 new NØA programs compiled. Both runs failed at index zero of the Lucas sequence (problem 63). A returned 1 instead of 2. B evaluated `fib(-1)` and raised `DOMAIN`. Six individual native checks confirmed the outcomes for B after the timing harness stopped on the error. A local repair using the first two cases and four held-out checks recovered A only. Repairs never enter the first-pass score or timings.

### Protocol and limits

- The [fixed suite](benchmarks/agent-100/suite.py) contains six independent inputs for each of 100 problems. Each trial alternated the first language across ten groups of ten tasks. Each request asked `claude-opus-5-5` for ten function bodies with three signed integer parameters, low effort and a 2,200-token output cap. The model received no tests, feedback or retries for incorrect code.
- A used `node cli.js guide`. After observing A, we shortened the NØA reference in B with `node cli.js guide task.txt` using only each batch’s statements. Python used identical prompts across both trials. The permitted operations differ. NØA includes functions such as `gcd` and `comb`, while Python was restricted to arithmetic, control flow, comprehensions and selected built-ins without imports. The results depend on that choice, guide length and model variability.
- API totals use reported input and output tokens including instructions and response overhead. Costs use [the standard rates](https://platform.claude.com/docs/en/models/opus-5-5/overview) of USD 4 per million input and USD 20 per million output tokens. No cache tokens were reported. The total estimate was USD 0.338108 before taxes or credits. The separate code measure sums `o200k_base` counts over decoded function bodies, excluding wrappers.
- Linux x86-64 on one logical CPU of an Intel Core Ultra 9 185H. Three offline Docker passes compared direct O2 ELF64 with CPython 3.13.18 (`-I -S`). Warm timing includes the call, loop and result comparison. We used seven adaptive samples per input and averaged the six medians per task. Cold timing includes process startup, arguments and printing, with a median over six launches. NØA compilation is excluded.
- We took the median per task across passes, then the median across 99 shared successes. The median of the individual Python/NØA time ratios was 10.67× warm and 30.98× cold in A, 11.20× warm and 32.54× cold in B. Harness overhead and interpreter startup matter for these small functions. These ratios do not predict end-to-end application performance.

## 0.7 · Program token counts

Use an optional development dependency in a fresh checkout. The compiler and the offline playground do not load this package.

```sh
npm install --no-save --package-lock=false --ignore-scripts gpt-tokenizer@3.4.0
node benchmark-tokens.js
```

The [counting script](benchmark-tokens.js) applies `o200k_base` independently to each example. Source uses LF and trimmed outer whitespace. JSON uses `JSON.stringify(parse(source))` without indentation. Compact uses the short source regenerated from that same tree. No instructions, chat framing, test cases or response envelopes enter the counts. Handwritten JSON may be shorter than the parser's expanded tree.

| File | Minified JSON | Formatted source | Compact |
| --- | ---: | ---: | ---: |
| copy.noa | 49 | 33 | 24 |
| energy.noa | 184 | 90 | 53 |
| fib.noa | 188 | 91 | 61 |
| fizzbuzz.noa | 170 | 89 | 58 |
| gcd.noa | 159 | 79 | 48 |
| heap.noa | 160 | 96 | 63 |
| mean.noa | 200 | 123 | 83 |
| sort.noa | 264 | 138 | 95 |
| **Total** | **1,374** | **739** | **485** |

The compact programs used **64.7% fewer tokens than minified JSON** and **34.4% fewer than formatted source** here. Other models, encodings and programs will differ. `node test-v6.js --static` compares both spellings byte for byte on Windows and Linux targets at O0 and O2.

## 0.6 · Selecting a numerical solution

```sh
node cli.js select examples/select.json
node cli.js select examples/select.json --native
```

The [sample job](examples/select.json) sums integers from 1 through n. It times n = 0, 4 and 2,048, and reserves 7 and 1,024 for validation. For the formula, a single operator edit replaces `n-1` with `n+1`. The square is rejected. The following values come from one recorded run of each native target on the same host. [Raw samples, batch sizes and edit history](measurements-0.6.json).

| Host | Formula, ns per suite | Loop, ns per suite | Selected |
| --- | ---: | ---: | --- |
| Windows x64 | 18.10 | 1,902.98 | Formula |
| Linux x86-64 in Docker | 19.62 | 1,562.18 | Formula |

The [native runner](measure-program.js) builds an O2 executable with a timing entry point. For each input it first calls main and records its full signed return value. Every timed call is compared to that reference. The runner compares the reference with the expected value. The harness doubles batch size until a sample lasts at least 1 ms or reaches 65,536 calls. Windows uses QueryPerformanceCounter and Linux uses CLOCK_MONOTONIC. Argument parsing inside the program, loop overhead and result checks are included. Launch, compilation and reporting are excluded.

The runner divides each batch time by its call count, sums the per-input times by round, then takes the median of seven totals. Only ordinary test inputs contribute. Close results may reverse due to scheduling noise. Rates are specific to this workload. The algorithmic difference between a closed formula and an increasing loop dominates this example. The identity can fail for negative inputs or when the signed product overflows.

The browser and default CLI use [the reference interpreter](agents.js). They prepare each program once, warm up twice, calibrate batches of up to 512 suites, then rotate candidate order over seven rounds. This includes virtual file setup and interpreter overhead. Use native measurement for decisions about native deployment. The playground limits a comparison to 15 seconds.

## 0.4 · Console executable optimization

Run `node benchmark-exe.js` on Windows x64. This compiles [energy.noa](examples/energy.noa) twice and starts each executable with a limit of 50,000,000. Each output is checked against the exact sum of squares formula wrapped to signed 64 bits. Both produced `6960524115266225536`.

| Mode | Machine code | PE file | Median wall time |
| --- | ---: | ---: | ---: |
| O0 | 1,000 bytes | 3,584 bytes | 186.32 ms |
| O2 (default) | 630 bytes | 3,584 bytes | 87.43 ms |

O2 was **2.13× as fast as O0** on this workload. It inlined the small square function and replaced the evenness check with a bit test, alongside register allocation and shorter branches. File alignment kept the total PE size unchanged.

The local run used an Intel Core Ultra 9 185H on Windows x64 with Node 24.16 as the driver. Timings include process startup, argument parsing, the calculation and stdout capture. Compilation is excluded. Each median covers 11 runs after two warm-ups, with alternating order. No CPU pinning. This measures one example against its unoptimized build. The separate DLL experiments below measure hot loops and use different programs.

## 0.3 · Direct machine code for Windows x64

Run `node benchmark-x64.js` on Windows x64 with 64-bit Node.js and Python. No C compiler is involved. The [driver](benchmark-x64.js) measures the sum of even squares using the same fixed input distribution as the older experiment below. Repeat it three times to reproduce the aggregation. All four variants passed the VM checks.

| Values | Scalar | Unrolled ×4 | Mask | AVX2 |
| ---: | ---: | ---: | ---: | ---: |
| 8 | **6.332 ns** | 8.810 ns | 8.308 ns | 9.181 ns |
| 256 | 207.239 ns | 142.444 ns | 239.331 ns | **31.529 ns** |
| 4,096 | 4,125.391 ns | 2,505.859 ns | 4,249.609 ns | **555.127 ns** |

These are median nanoseconds per pass on one Intel Core Ultra 9 185H running Windows x64, Node 24.16 and Python 3.13. Each cell is a median of three process medians. At 4,096 elements the three AVX2 medians were 553.467, 562.012 and 555.127 ns. The gain was **7.43× over the direct scalar loop** and **4.51× over the unrolled loop**. The eight-element winner varied by run. AVX2 needs at least 16 values to enter its vector loop.

The [worker](measure.py) checks 45 inputs per candidate, calibrates the number of passes, rotates order and records nine rounds after two warm-ups. It times repeated passes over the same in-memory buffer through the DLL's batch function. The measurements exclude code generation, loading, checking, cache I/O and almost all host-call overhead. The CPU was not pinned. The 0.2 benchmark includes a function call per pass and uses a different harness. Do not compare the two tables as a version speedup or a language ranking.

## 0.2 · C export

Question: how fast is a function generated from [even → square → sum](examples/energy.json) on an in-memory array of signed 16-bit integers?

The native target emits C with explicit AVX2 intrinsics. The two handwritten C baselines use a conditional and a branchless expression respectively. The same optimizing compiler processes all three together. It may vectorize any baseline. The comparison measures implementation choices, including the use of intrinsics. A C programmer could write the same intrinsics.

| Values | C conditional | C branchless | NØA generated C, AVX2 | Fastest C baseline / NØA |
| ---: | ---: | ---: | ---: | ---: |
| 8 | 8.68 ns | 9.39 ns | 10.01 ns | 0.87× |
| 256 | 117.87 ns | 104.98 ns | 42.28 ns | 2.48× |
| 4,096 | 1,826.87 ns | 1,498.70 ns | 688.20 ns | 2.18× |

Local Windows x64 run on an Intel Core Ultra 9 185H with Zig 0.17.1 as the C compiler. Each cell is the median of three process medians. Each process runs three warm-up rounds and nine timed batches, rotating function order. The 4,096-element NØA medians were 677.01, 688.20 and 702.27 ns. No CPU pinning. Frequencies, cache residency and other workloads can affect these times.

The [harness](benchmark.c) repeatedly uses the same prepared, seeded input via volatile function pointers and consumes the sums. It excludes JSON parsing, generation, compilation, allocation and I/O. It checks lengths 0–4,096 against the C reference, an all-−32768 array, empty input and invalid size/pointer guards. This is a hot-loop microbenchmark. It says nothing about relative performance on general programs, handwritten SIMD, Rust or Rattle.

### Reproduce

From the repository root, generate the header with Node.js. The command writes `generated.h`.

```sh
node -e "const r=require('./noa').request({action:'emitC',program:require('./examples/energy.json')}); if(!r.ok) throw Error(r.error.message); require('fs').writeFileSync('generated.h',r.source)"
```

On an AVX2-capable Windows computer with Zig on the path, run the following. Repeat the executable three times to reproduce the aggregation.

```powershell
zig cc -O3 -mavx2 benchmark.c -o perf.exe
.\perf.exe
```

A compiler such as Clang can also build the source. Omit the AVX2 flag and target a baseline CPU to test the portable fallback. Check the mode printed by the harness. Only run AVX2 binaries on compatible CPUs.

With AVX2 explicitly disabled, a separate local run at 4,096 elements measured 3,377 ns for generated portable C versus 2,325 ns for the branchless baseline. The speedup above depends on the specialized vector path.

### Differential tests

The following optional test compares 12 generated functions against precomputed JS VM results on 50 inputs each. The inputs include all 65,536 signed 16-bit values across 16 full-size batches, plus boundary cases and tails. A batch tests one aggregate result, not every possible array.

```powershell
node test-native.js | Set-Content conformance.c -Encoding utf8
zig cc -O3 -mavx2 conformance.c -o conformance.exe
.\conformance.exe
```

### Numeric contract

The emitted C function takes a valid pointer to at least `n` signed 16-bit elements, with `0 ≤ n ≤ 4096`. It returns `INT64_MIN` for excessive length or a null pointer with positive length. The caller owns the buffer. A null pointer with zero length is valid.

Each square is at most 2³⁰. The sum is bounded by 2⁴², which fits both the reference VM's exact integer range and a signed 64-bit accumulator. Two adjacent −32768 inputs produce a pair sum of 2³¹. The vector path zero-extends that 32-bit pattern before accumulation. This argument covers these bounds only. No compiler proof has been produced.

## WebAssembly

Run `node benchmark.js` to compare the JS interpreter with a fused Wasm loop for the same operation over floating-point lists. This benchmark uses a different representation and input distribution from the native test. It includes validation, execution planning and transfer to Wasm memory, with warm modules. It excludes process startup, JSON parsing and tracing. Nine measured batches follow three warm-up batches.

The ratio includes the effect of fusing three passes and avoiding intermediate arrays. For short lists, planning and transfer can dominate. A value above 1 in the JS/Wasm column means the Wasm path took less time.
