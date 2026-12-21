# NØA · A programming language for AI agents

**Write a program in NØA or generate it as JSON. Compile it directly to a standalone Windows executable.** NØA 0.4 adds loops, branching, recursion, local arrays and automatic x86-64 optimization.

[Download the playground](https://github.com/ysfAskri/noa/raw/refs/heads/main/NOA.html) · [Agent protocol](PROTOCOL.md) · [Native benchmarks](BENCHMARKS.md) · [Français](README.fr.md)

![From energy.noa to energy.exe. Keeping 2 and 4, squaring them and summing gives 20.](graph.svg)

## Build your first executable

Use Node.js 22+ to build, or download the [single-file playground](https://github.com/ysfAskri/noa/raw/refs/heads/main/NOA.html) and click **Compiler en .exe**. On Windows x64 the resulting console application runs independently of Node and Python.

```powershell
git clone https://github.com/ysfAskri/noa.git
cd noa
node cli.js build examples/energy.noa energy.exe
.\energy.exe 4
# 20
.\energy.exe 8
# 120
```

```text
fn square(x) {
  return x * x;
}

fn energy(n) {
  let total = 0;
  for i in 1..n + 1 {
    if i % 2 == 0 {
      total = total + square(i);
    }
  }
  return total;
}

fn main() {
  let limit = arg(0, 4);
  print(energy(limit));
  return 0;
}
```

The [compiler](exe.js) is written in JavaScript. It allocates registers, inlines small functions and encodes x64 instructions. The [PE writer](pe.js) builds the executable without a C intermediate, external assembler or linker. On this example, optimization cut machine code from **1,000 to 630 bytes**. [Reproduce the measurements](BENCHMARKS.md).

Try [recursive Fibonacci](examples/fib.noa), [Euclid's algorithm](examples/gcd.noa), [insertion sort](examples/sort.noa) or [FizzBuzz](examples/fizzbuzz.noa). The compiler currently focuses on signed integers and fixed local arrays. Read the [language guide](LANGUAGE.md) for the syntax, agent JSON format and limits.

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
| Parse structured source or compile a console application | `parse`, `emitExe` |
| Generate, refactor or repair a program | `synthesize`, `factor`, `patch` |
| Execute and inspect intermediate values | `run`, `trace` |
| Check examples or find a counterexample on a finite domain | `verify`, `audit` |
| Emit a DLL or measure native candidates | `emitX64`, `tune` |
| Generate optional C source for integration | `emitC` |

## From a program to machine code

The **JavaScript VM** provides the reference result. **WebAssembly** fuses supported list reductions in the browser or Node. **Windows x64** runs independently of the VM once exported. The earlier **C exporter** remains available separately.

For the sum of even squares over 4,096 elements on one Intel Core Ultra 9 185H, the direct AVX2 loop took **555 ns** per pass versus **4,125 ns** for the direct scalar loop. Short inputs favored other variants. These are warm kernel timings, excluding compilation and process startup. [Reproduce the benchmark](BENCHMARKS.md).

## Develop

Use Node.js 22 or newer. No install step is needed.

```sh
node test.js
node test-exe.js
node test-x64.js --static
node benchmark.js
node build.js
```

The build embeds the [agent runtime](noa.js), emitters, examples and [playground logic](app.js) in a single HTML file. On Windows x64 with Python, run `node test-x64.js` for native execution tests. These checks are experimental and do not provide a general proof of correctness.

Have a case where an agent chose the wrong program or an optimization changed a result? [Share a minimal program, input and expected output](https://github.com/ysfAskri/noa/issues/new).
