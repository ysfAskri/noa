# NØA · A programming language for AI agents

**An agent can propose several short programs, repair mistakes against examples and keep the fastest solution that passes its tests.** NØA 0.8 compiles the result directly to Windows and Linux x86-64.

[Download the offline playground](https://github.com/ysfAskri/noa/raw/refs/heads/main/NOA.html) · [Agent request](examples/select.json) · [Protocol](PROTOCOL.md) · [Benchmarks](BENCHMARKS.md) · [Français](README.fr.md)

## Let the agent emit just the computation

```text
#sum(D,d*d)
```

For input `123` this returns `14`. The host can supply `#` itself. It binds `a`, `b` and `c` to integer arguments, and `D` streams the decimal digits of `a`. The compiler lowers the reduction to a native loop. No array or external runtime process is needed for the loop.

| Agent program | Meaning | Example |
| --- | --- | --- |
| `#gcd` | Greatest common divisor of a and b | 84, 30 → 6 |
| `#sum(i*i)` | Sum squares from 1 through a | 5 → 55 |
| `#count(D,d==0)` | Count decimal zeros | 1020 → 2 |
| `#fib(a,2,1)` | Fibonacci recurrence with custom seeds | 0 → 2 |

```js
const noa = require("./noa");
const task = "Sum the squared digits of a nonnegative integer";
const { guide } = noa.request({ action: "guide", task, terse: true });
// Give the model the task, the parameter names and the guide.
const program = "#" + "sum(D,d*d)";
const result = noa.request({ action: "run", program, args: [123] });
console.log(result.value); // "14"
console.log(noa.request({ action: "pack", program: "@gcd(arg(0),arg(1))" }).program); // "#gcd"
```

**What did Claude Opus 5.5 actually use?** With the direct prompt, 100 integer problems took **8,352 API tokens in NØA and 9,060 in Python**. The first prompt used 44 more tokens than Python. Both languages passed 100/100 on each trial. The two trials together saved 3.69% of API tokens and cost 9.86% more for NØA because of output tokens. [Compare both prompts, costs and execution times](BENCHMARKS.md).

## Three candidates, one answer

Ask an agent to sum the integers from 1 to `n`. It submits a loop, a formula with an off-by-one error and a square. Give NØA three examples to work with and reserve two more for validation.

| Candidate | Compact source | Outcome on the example |
| --- | --- | --- |
| Loop | `@n:=arg(0);s:=0;for i:1..n+1{s+=i}^s` | Passes all five cases |
| Formula | `@n:=arg(0);^n*(n-1)/2` | Repaired to `n*(n+1)/2` and fastest on both test hosts |
| Square | `@n:=arg(0);^n*n` | Rejected after returning 16 instead of 10 for 4 |

Try the [complete task](examples/select.json) with Node.js 22+. The compiler and agent runtime have no packages to install.

```sh
git clone https://github.com/ysfAskri/noa.git
cd noa
node cli.js select examples/select.json
```

The result contains the winning program, a ranked list of timings, the edit history and rejected candidates. In the [offline playground](https://github.com/ysfAskri/noa/raw/refs/heads/main/NOA.html), open **Agents IA**, change a candidate and click **Tester et classer**. Turn off automatic repair to see which solution survives.

![The offline playground comparing three NØA programs in the browser VM. The formula wins after a one-operator repair.](lab.png)

## Write less, test more

On the eight bundled examples the compact syntax used **485 tokens** with `o200k_base`, down from 739 in formatted NØA and 1,374 in minified parser JSON. This counts program bodies only. [Reproduce the measurements](BENCHMARKS.md) or [learn the syntax](LANGUAGE.md).

```sh
node cli.js compact examples/energy.noa
node cli.js repair examples/repair.json
node cli.js select examples/select.json --native
```

- **`compact`** produces a short `@` program and checks the round trip. An agent can also write this form directly anywhere source is accepted.
- **`repair`** tries local edits within a fixed budget. The first passing proposal faces the reserved tests. A failure there vetoes it. Results include the exact change and its location.
- **`select`** ranks validated candidates by the median of seven measurements. JSON and browser requests use the reference VM. The explicit local `--native` command runs trusted numeric code on the host CPU. It checks full return values and times repeated calls inside the process.

A faster program on these inputs may behave differently elsewhere. The sample formula assumes nonnegative inputs small enough to avoid signed overflow. Supply representative tests, especially boundary cases. Run untrusted native code in isolation.

## Connect an agent

```js
const noa = require("./noa");
const job = require("./examples/select.json");
const result = noa.request({ ...job, targets: ["windows-x64", "linux-x64"] });
if (!result.ok) console.log(result.error);
else if (!result.pass) console.log(result.rejected);
else console.log(result.winner, result.program, result.artifacts.map(a => a.format));
```

Omit `targets` to keep binary data out of the model context. `node cli.js` also accepts the same JSON on standard input. [The protocol](PROTOCOL.md) describes the exact request and response fields.

## Compile a program with virtual files

Suppose an agent needs to compute the mean of a file of readings. The result should be `14.5` for three readings, an empty file should return status 1, and a missing file should produce a specific error. [This request](examples/agent.json) contains the entire algorithm and those three cases. Run it from the project directory.

```sh
node cli.js < examples/agent.json
```

PowerShell accepts `Get-Content -Raw examples/agent.json | node cli.js`. No packages or model credentials are needed. To try the protocol from JavaScript and keep the binaries out of the log, run this code at the repository root.

```js
const noa = require("./noa");
const job = require("./examples/agent.json");
const result = noa.request(job);

if (!result.ok) console.log(result.error);
else if (!result.pass) console.log(result.results.filter(test => !test.pass));
else console.log(result.artifacts.map(a => a.format)); // [ 'PE32+', 'ELF64' ]
```

| What the agent needs | Request | What comes back |
| --- | --- | --- |
| Discover supported instructions | `describe` | Operand forms, limits, examples and error codes in `structured` |
| Inspect a generated program | `check` | Types, function names and every literal file read, write and append |
| Try an input | `run` | Standard output, return value and changed virtual files |
| Find a mistake | `verify` | Failing case index, mismatched fields, expected and actual results |
| Produce executables | `compile` | Checked effects, test results and one base64 artifact per requested target |

Change the first expected file to `"mean.txt": "15\n"`. The response now contains `"pass": false`, `"mismatch": ["files"]` and `"artifacts": []`. The agent can fix its program and submit it again. A type error can also point straight to a JSON statement such as `/functions/main/body/3`.

## What runs on the machine

NØA supports binary64 floats, resizable arrays, byte buffers and file I/O. Both [structured JSON](examples/agent.json) and [text](examples/mean.noa) use the same type checker and compiler. Here is the core calculation in text form.

```text
fn main() {
  let data = read_numbers("measures.txt");
  let n = len(data);
  if n == 0 { return 1; }

  let sum = 0.0;
  for i in 0..n { sum = sum + data[i]; }
  free(data);
  write_file("mean.txt", sum / n);
  append_file("mean.txt", "\n");
  return 0;
}
```

The [complete example](examples/mean.noa) also prints the result. Test it in memory, then build either target from the same host.

```sh
node cli.js verify examples/mean.noa examples/mean-cases.json
node cli.js build examples/mean.noa mean.exe
node cli.js build examples/mean.noa mean.elf
```

Run the binary in a fresh directory containing a copy of [measures.txt](examples/measures.txt). Use `.\mean.exe` on Windows x64 or `./mean.elf` on Linux x86-64 with glibc. It prints `14.5` and **creates or replaces `mean.txt` in the working directory**. Files supplied to the VM stay in memory and are never embedded in the binary.

The [compiler](exe.js) generates x86-64 instructions, including SSE2 floating-point operations. It writes [PE32+](pe.js) and [ELF64](elf.js) directly, without intermediate C, an external assembler or a linker. The [runtime](system.js) uses system libraries for memory, file access and decimal conversion. O2 enables constant folding, small function inlining, register allocation and shorter branches. Pass `O0` after the output path to compare.

**Execution boundary.** The structured JSON API never starts a generated executable. The host can supply `allowFiles` to check literal paths at compile time. Native code and the explicit `run-files` CLI access real files with the caller's permissions. Run untrusted programs in isolation. Example-based tests cover the supplied cases only.

Try [dynamic arrays](examples/heap.noa), [binary copy](examples/copy.noa), [recursive Fibonacci](examples/fib.noa), [insertion sort](examples/sort.noa) or the [sum of even squares](examples/energy.noa) below.

![An agent supplies a program to sum the squares of even numbers. With a limit of 4 the answer is 20.](graph.svg)

## Numeric graphs and tuned DLLs

The earlier graph language remains available under **Graphes** in the playground. A graph can be interpreted, synthesized from examples or compiled to a DLL for supported numeric chains.

```sh
node cli.js build examples/energy.json energy.dll scalar
```

The command above works with Node.js alone, including on a non-Windows build host. To let NØA select a variant, use Windows x64 with Node.js and 64-bit Python 3.

```sh
node cli.js tune examples/energy.json
node cli.js build examples/energy.json tuned.dll
```

For the example above, NØA compares a scalar loop, four-way unrolling, branchless masking and AVX2 where supported. The tuner checks outputs against the VM before timing, then caches the winning strategy locally. The DLL accepts fresh data. Open **Code machine** in the [offline playground](NOA.html) to inspect the instruction bytes or export a variant manually.

The first native target handles **one signed 16-bit list**, optional even or odd filtering, at most one square, then sum or count. [Native guide and calling example](X64.md) · [Measurements](BENCHMARKS.md).

## Give it examples. Get an executable program.

| Input | Expected |
| --- | ---: |
| `[1, 2, 3, 4]` | 20 |
| `[5, 6, 7, 8]` | 100 |
| `[-2, 3, 5]` | 4 |

```sh
node cli.js synthesize examples/learn.json
```

The synthesizer tries **126 pipelines** and finds two shortest answers. One keeps the even numbers before squaring. The other squares first. Both pass these examples. An agent can inspect both and test a broader domain before deciding which to use.

```json
{
  "nodes": [
    [0, "input", [1, 2, 3, 4]],
    [1, "even", 0],
    [2, "square", 1],
    [3, "sum", 2]
  ],
  "out": 3
}
```

Open [NOA.html](NOA.html) offline and select **Graphes → Synthétiser** to try it. The interface is in French. Synthesis enumerates typed instruction sequences up to length five. It does not train a model.

## Teach the language a new operation

```js
const noa = require("./noa");
const original = require("./examples/repeated.json");
const { program, extracted } = noa.factor(original, "evenEnergy");

console.log(extracted.calls);              // [3, 7]
console.log(noa.run(program));             // 120
console.log(noa.run(program, "wasm"));     // 120

const variant = noa.patch(program, [
  { scope: "evenEnergy", id: 1, was: "even", op: "odd", args: [0] }
]);
console.log(noa.run(variant));             // 84
console.log(noa.run(program));             // 120, unchanged
```

The [original program](examples/repeated.json) repeats a calculation on two inputs. The [factored program](examples/composed.json) defines it once and calls it twice. Top-level instructions drop from nine to five. Both calls still run. Inspect `3/1` and `7/1` in the trace to see where the shared edit took effect.

## A machine-readable feedback loop

An agent sends one JSON request to `node cli.js` on standard input and reads one JSON response. A type error identifies exactly what to change.

```json
{"action":"check","program":{"nodes":[[0,"input",2],[1,"even",0]],"out":1}}
```

```json
{"ok":false,"error":{"code":"TYPE","scope":null,"id":1,"op":"even","argument":0,"ref":0,"expected":"list","actual":"num","message":"Argument 1 : liste attendue"}}
```

| Goal | Actions |
| --- | --- |
| Discover the instruction set and check types | `describe`, `check` |
| Parse structured source, test before compiling or emit directly | `parse`, `compact`, `repair`, `select`, `compile`, `emitExe` |
| Generate, refactor or repair a program | `synthesize`, `factor`, `patch` |
| Execute and inspect intermediate values | `run`, `trace` |
| Check examples or find a counterexample on a finite domain | `verify`, `audit` |
| Emit a DLL or measure native candidates | `emitX64`, `tune` |
| Generate optional C source for integration | `emitC` |

## From a program to machine code

The **JavaScript VM** provides the reference result. **WebAssembly** fuses supported list reductions in the browser or Node. **Windows and Linux x64** applications run independently of the VM once exported. The earlier **C exporter** remains available separately.

For the sum of even squares over 4,096 elements on one Intel Core Ultra 9 185H, the direct AVX2 loop took **555 ns** per pass versus **4,125 ns** for the direct scalar loop. Short inputs favored other variants. These are warm kernel timings, excluding compilation and process startup. [Reproduce the benchmark](BENCHMARKS.md).

## Develop

Use Node.js 22 or newer. No install step is needed.

```sh
node test.js
node test-exe.js
node test-v5.js
node test-v6.js
node test-v7.js
node test-v8.js
node test-x64.js --static
node benchmark.js
node build.js
```

To run the Linux x64 suite in Docker, use the following command from the repository root in a POSIX shell. It mounts the sources read-only and runs generated programs in temporary storage.

```sh
docker run --rm --network none --user node --read-only --cap-drop=ALL \
  --security-opt=no-new-privileges --tmpfs /tmp:rw,exec,size=128m \
  --mount "type=bind,src=$PWD,dst=/src,readonly" -w /tmp \
  node:24.21.0-trixie-slim sh -ec 'node /src/test-v8.js; node /src/test-v7.js; node /src/test-v6.js; node /src/test-v5.js; node /src/test-exe.js; node /src/test.js; node /src/test-x64.js --static'
```

The build embeds the [agent runtime](noa.js), emitters, examples and [playground logic](app.js) in a single HTML file. On Windows x64 with Python, run `node test-x64.js` for native execution tests. These checks are experimental and do not provide a general proof of correctness.

Have a case where an agent chose the wrong program or an optimization changed a result? [Share a minimal program, input and expected output](https://github.com/ysfAskri/noa/issues/new).
