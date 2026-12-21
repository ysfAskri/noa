# NØA 0.4 agent protocol

Call `require("./noa").request(message)` or send one UTF-8 JSON object to `node cli.js` on stdin. The CLI writes one JSON object. No state persists across requests. Pass the returned `program` into the next request.

| Action | Required fields | Optional fields | Successful result besides `ok` |
| --- | --- | --- | --- |
| describe | — | — | version, limits, requests, types, operations, examples |
| parse | program (source text) | — | structured program |
| emitExe | program (source or structured JSON) | optimize | exeBase64, target, codeBytes, fileBytes, functions, stats |
| check | program | — | output type and expanded step count |
| run | program | backend | value, backend and kernel count or native selection report |
| emitX64 | program | variant | target, variant, available, codeBytes, format, dllBase64 |
| tune | program | — | value, winner, cache, checkedInputs, rejected, timing details for nonempty input |
| trace | program | — | trace of {id, op, value} |
| patch | program, edits | — | validated program |
| factor | program | name | program, extracted or null |
| verify | program, cases | — | pass, results |
| synthesize | cases | maxDepth | program, tried, matchCount, matches |
| audit | program, reference, domain | backend | pass, tested, total, optional counterexample |
| emitC | program | — | source, contract, avx2 |

An accepted request returns `ok:true`. A failed comparison returns `ok:true, pass:false` and CLI status 2. Invalid requests, compilation failures and runtime errors return `ok:false`, a structured `error` and status 1. Success has status 0. Use the error code and fields, not the localized message, to decide what to repair.

## Structured programs

Send a source string or a JSON object with a `functions` field. The [language guide](LANGUAGE.md) lists statement and expression forms. In this mode, `check` reports functions and return type. `run` accepts an optional `args` array and returns stdout, exitCode and a decimal string value. `emitExe` returns the complete PE image. The API never launches the executable. The remaining graph-only actions use the earlier format below.

## Graph representation

A program has `nodes`, a single output ID `out` and optional definitions `defs`. A row is `[id, operation, ...arguments]`. IDs are unique nonnegative safe integers within one scope. References need not precede their uses. Every node and parameter contributes to the output. The runtime rejects cycles, missing references, wrong arity and type mismatches. Computation follows argument order, with shared dependencies computed once.

| Instruction | Input | Result |
| --- | --- | --- |
| input | literal finite number or list of finite numbers | num or list |
| even, odd | list | list of even or odd integers, preserving order |
| square, sort | list | squares or numeric ascending list |
| count, sum | list | num, zero on empty input |
| add, sub, mul, div | num, num | num, left operand first |

All numbers are JavaScript binary64. Division by zero and non-finite intermediate results are errors. No file I/O or host code is part of the instruction set.

A definition maps an identifier to `{params, nodes, out}`. The parameter types are `num` and `list`. Their local IDs are 0 through arity minus one. The output must be a local instruction. Names start with an ASCII letter, then letters, digits or underscores, with 40 characters maximum. Built-ins and Object prototype names are reserved. Calls may nest without recursion. All definitions are checked, including unused ones. Limits are 32 definitions, 8 parameters per definition, 64 rows per body, 512 expanded steps and 4,096 items per list. Each call adds a return step. A nested trace ID such as `3/1` identifies local instruction 1 inside call 3.

## Edit, test and synthesize

- **patch** replaces existing rows on a private copy. Each edit is `{id,op,args}` with optional `scope` (definition name, null for main) and `was` (expected previous operation). Each target may appear once. The final state is validated as a unit. Check the original program again if you receive `CONFLICT`.
- **factor** looks for a repeated computation rooted at top-level instructions and extending back to input literals. It requires identical structure and parameter types, two or more non-input nodes, and no external uses of interior results. The chosen match removes the most top-level rows. Its root IDs stay stable. The definition name defaults to `learned`.
- **verify** takes 1–64 cases, each `{"inputs":{"0":[1,2]},"expected":4}`. Overrides target top-level input IDs. Omit an override to keep its original value. Scalar comparison uses numeric equality and list comparison uses elementwise equality with equal length.
- **synthesize** takes 1–16 cases of the same form with exactly one list input at ID 0. Lists may contain up to 128 numbers. The search enumerates unary pipelines of length 1 through `maxDepth` (default 5, maximum 5). It returns the first shortest candidate instantiated with the first example, the number of matches at that depth and up to 16 matching instruction sequences. It returns `NO_MATCH` if none fit. Evaluate on unseen cases before accepting a candidate.
- **audit** runs the candidate against the JS reference over every list drawn from a finite alphabet up to a length bound. Only the specified top-level input varies. It returns the first mismatch, shortest lengths first. Both programs must complete for every tested input. The limit is 16 distinct alphabet values, length 8 and 4,096 generated lists, with an additional static work cap for large programs. Passing covers only that domain.

```js
const noa = require("./noa");
const reference = require("./examples/energy.json");
const program = noa.synthesize(require("./examples/learn.json")).program;
const domain = {id:0, values:[-2,-1,0,1,2], maxLength:4};
console.log(noa.request({action:"audit",program,reference,domain,backend:"wasm"}));
// {ok:true, pass:true, tested:781, total:781}
```

## Execution targets

`emitX64` writes a Windows PE32+ DLL to a base64 string, defaulting to `scalar`. It can run in a browser. Use `available` to discover valid variants for a program. This field describes generated implementations, not your CPU features.

`tune` and `run` with `backend:"auto"` require Node on Windows x64 with 64-bit Python. Both validate native results against the reference VM. Tune forces measurement. Auto reuses the saved winner when applicable. Unsupported programs return an error. Audit supports only js and wasm. The CLI-only `build` command writes a DLL to a new path and is deliberately absent from the JSON request API. See [the x64 contract](X64.md).

`run` defaults to `js`. With `backend:"wasm"`, supported reductions use generated WebAssembly. A sum or count can absorb up to eight adjacent, unshared even, odd or square operations. Other instructions remain interpreted. The reported backend is wasm only if at least one kernel ran. Traces always use JS to retain intermediate values.

`emitC` accepts a single signed 16-bit list, optional consistent parity filtering and up to one square, ending in sum or count. The emitted function takes new data at each call. The [native contract and benchmark](BENCHMARKS.md) describe the target. No supplied code is compiled or executed by this action.

## CLI shortcuts

```sh
node cli.js describe
node cli.js check examples/energy.json
node cli.js run examples/composed.json wasm
node cli.js trace examples/composed.json
node cli.js factor examples/repeated.json evenEnergy
node cli.js patch examples/composed.json examples/to-odd.json
node cli.js verify examples/composed.json examples/cases.json
node cli.js synthesize examples/learn.json 3
node cli.js emitC examples/energy.json
node cli.js emitX64 examples/energy.json scalar
node cli.js tune examples/energy.json
node cli.js run examples/energy.json auto
node cli.js build examples/energy.json energy.dll
```

For audit, use the JSON request on stdin or the JavaScript API above.
