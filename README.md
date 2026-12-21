# NØA · A programming language for AI agents

**An agent can describe what a program should do, generate candidates, edit a single instruction and check the result against a reference.** NØA 0.2 is an experimental language for arithmetic and numeric lists. It runs locally with no model or package dependencies.

[Download the playground](https://github.com/ysfAskri/noa/raw/refs/heads/main/NOA.html) · [Agent protocol](PROTOCOL.md) · [Native benchmarks](BENCHMARKS.md) · [Français](README.fr.md)

![NØA, a programming language for AI agents. Two instructions share one input to compute a mean.](graph.svg)

## Give it examples. Get an executable program.

| Input | Expected |
| --- | ---: |
| `[1, 2, 3, 4]` | 20 |
| `[5, 6, 7, 8]` | 100 |
| `[-2, 3, 5]` | 4 |

```sh
git clone https://github.com/ysfAskri/noa.git
cd noa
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

Open [NOA.html](NOA.html) offline and select **Synthétiser** to try it. The interface is in French. Synthesis enumerates typed instruction sequences up to length five. It does not train a model.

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
| Generate, refactor or repair a program | `synthesize`, `factor`, `patch` |
| Execute and inspect intermediate values | `run`, `trace` |
| Check examples or find a counterexample on a finite domain | `verify`, `audit` |
| Generate a specialized C function for signed 16-bit input | `emitC` |

## From a program to machine code

The **JavaScript VM** is the reference interpreter. The **WebAssembly backend** emits binary instructions for supported list reductions. The **C target** generates a standalone function, including an AVX2 implementation for supported sums of squares. A C compiler turns the function into native machine code.

On one local benchmark, the generated AVX2 loop took **688 ns** for 4,096 signed 16-bit numbers. The faster of two ordinary C implementations took **1,499 ns**. At eight numbers, ordinary C was faster. See the [reproduction steps and limitations](BENCHMARKS.md). This comparison covers one algorithm on one CPU.

## Develop

Use Node.js 22 or newer. No install step is needed.

```sh
node test.js
node benchmark.js
node build.js
```

The build embeds [the agent runtime](noa.js), [Wasm emitter](wasm.js), [native emitter](native.js), examples and [playground logic](app.js) in a single HTML file. The runtime has bounded execution and floating-point arithmetic. Its checks are experimental and do not provide a general proof of correctness.

Have a case where an agent chose the wrong program or an optimization changed a result? [Share a minimal program, input and expected output](https://github.com/ysfAskri/noa/issues/new).
