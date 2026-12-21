# NØA 0.8 · Agent protocol

Call `require("./noa").request(message)` or send one UTF-8 JSON object to `node cli.js` on stdin. The CLI writes one JSON response. Each structured request is independent. Pass the returned program into the next request.

| CLI status | Response | How to proceed |
| --- | --- | --- |
| 0 | `ok:true` and no failed comparison | Read the result |
| 1 | `ok:false` with `error` | Inspect the code, location and other fields |
| 2 | `ok:true, pass:false` | Inspect failing cases and resubmit |

## Structured programs

Send source text or an object containing `functions`. Start with `{"action":"describe"}` and read `structured` for valid operations, forms, limits and examples. The [language guide](LANGUAGE.md) defines their meaning. For a complete two-target request see [agent.json](examples/agent.json).

| Action | Required fields | Optional fields | Successful result besides `ok` |
| --- | --- | --- | --- |
| describe | — | — | version, requests, structured, graph instructions and examples |
| guide | — | task (text), terse (boolean) | guide (a short syntax reference for the model) |
| parse | program (source text) | — | program in JSON form |
| pack | program | — | program, inputBytes, bytes, inputCost, cost, unit |
| compact | program | — | program in @ form, bytes, inputBytes |
| repair | program, cases | holdout, maxAttempts, allowFiles | pass, changed, attempts, edits and program on success |
| select | candidates, cases | repair, holdout, maxAttempts, allowFiles, targets | pass, engine, winner, program, ranking, rejected, artifacts |
| check | program | allowFiles | type, functions, effects |
| run | program | args, files | backend, stdout, exitCode, value, files when written |
| verify | program, cases | — | pass, results, effects |
| compile | program, cases | targets, optimize, allowFiles | pass, results, effects, artifacts |
| emitExe | program | target, optimize | exeBase64, format, target, optimized, codeBytes, fileBytes, functions, stats |

## Choose the agent's syntax reference

```json
{"action":"guide","task":"Count how many digits of a are zero.","terse":true}
```

Pass the returned `guide` string with the original task. The operation matches English and French keywords locally. It only selects hints and never reads tests. A valid `task` contains non-whitespace text and at most 65,536 UTF-16 code units. The hints may omit useful operations. Omit `task` to receive the full integer reference, also available in `describe().structured.guide`. The CLI accepts `node cli.js guide` or `node cli.js guide task.txt`. This operation never calls a model.

Set `terse:true` or run `node cli.js guide task.txt --terse` to explicitly request a bare expression. These English hints refer to C-style operators. The model emits NØA. No C compiler is involved. Tell the model which of `a`, `b` and `c` hold its integer inputs. Prepend `#` to its returned body and verify it locally.

```json
{"action":"verify","program":"#count(D,d==0)","allowFiles":{},"cases":[{"args":[1020],"expected":{"value":"2"}},{"args":[0],"expected":{"value":"1"}}]}
```

Use `expected.value` for full-width integers. Verify with a file policy and independent cases before running any native image.

### Minimize code carried into the next request

```json
{"action":"pack","program":"@gcd(arg(0),arg(1))"}
```

The result contains `program:"#gcd"`. The default scorer measures UTF-8 bytes and requires no package. `node cli.js pack examples/digits.noac --tokens` uses the optional `gpt-tokenizer@3.4.0` package with `o200k_base`. Hosts can supply their own synchronous tokenizer as the second argument to `require("./compact").pack(program, text => encode(text).length)`. Token counts are specific to that tokenizer. A shorter representation can save space when reused. It does not change usage already billed.

The candidate set contains the original text, its compact `@` spelling and eligible `#` forms. After lifting eligible argument expressions into the standard integer function, NØA checks the resolved program before accepting each shortcut. If a local shadows a shortcut, the check prevents a different binding from being selected. Use `compact` to expand a `#` program back to the explicit `@` function wrapper. A successful `repair` on a `#` input also tries to keep the result packed.

## Compact programs, repair and selection

A `program` may be a [compact source string](LANGUAGE.md), ordinary source or structured JSON. `compact` validates the program and checks the round trip before returning a string. The byte fields measure UTF-8. For a JSON input, `inputBytes` uses `JSON.stringify`. Token counts depend on the encoding.

### Repair an incorrect result

```json
{
  "action": "repair",
  "program": "@x:=arg(0);^x+x",
  "allowFiles": {},
  "cases": [
    {"args":[3],"expected":{"value":"9"}},
    {"args":[5],"expected":{"value":"25"}}
  ],
  "holdout": [{"args":[-2],"expected":{"value":"4"}}]
}
```

The result contains `program:"@x:=arg(0);x*x"`. The edit changes `add` to `mul` at `/functions/main/body/1/1/0`. Syntax insertions instead carry a UTF-16 offset in the source at that step. `initial` reports the original problem when available. `changed` tracks repairs. Formatting alone does not count.

The search admits up to two missing delimiters, one static correction and one behavioral edit. It can try a nearby variable or function name, a misspelled operation, an explicit integer cast, another arithmetic, comparison or logical operator, or a one-unit change to an integer or loop bound. It never writes a solution from the expected answers. It stops at the first passing candidate. It cannot infer arbitrary algorithms. A successful answer normally uses compact text, with structured JSON as a fallback for identifiers that cannot round-trip.

`maxAttempts` is 1–96, default 48, per candidate. Both `repair` and `select` take 1–16 `cases` plus optionally 1–16 `holdout` cases in the format below. Holdout results never guide edits. A failure there rejects the proposal without a second search. The host should keep trusted tests and `allowFiles` separate from model output. Use `expected.error` to specify intentional runtime errors. A matching exit status alone cannot validate a runtime error.

When no correction passes, `pass:false` comes with `reason` such as `SYNTAX`, `NO_MATCH`, `BUDGET` or `HOLDOUT`. A failed repair does not return an accepted program. The CLI accepts `node cli.js repair examples/repair.json` or `node cli.js repair file.noa cases.json`.

### Select the fastest validated candidate

```json
{
  "action": "select",
  "repair": true,
  "allowFiles": {},
  "candidates": [
    {"name":"loop","program":"@n:=arg(0);s:=0;for i:1..n+1{s+=i}^s"},
    {"name":"formula","program":"@n:=arg(0);^n*(n-1)/2"}
  ],
  "cases": [
    {"args":[4],"expected":{"value":"10"}},
    {"args":[2048],"expected":{"value":"2098176"}}
  ],
  "holdout": [{"args":[7],"expected":{"value":"28"}}]
}
```

Supply 2–8 uniquely named candidates. `repair` defaults to false. The shared file policy and cases apply to each candidate. NØA rejects failures before ranking. At least one case must expect a normal result. Each successful row contains `medianNs` for the entire timed suite, seven `samplesNs` and `relative` (time divided by the best median). Expected errors and validation cases do not contribute to the score. Break exact ties in submission order. `winner` names the fastest validated candidate and `program` contains the version actually measured. When no candidate passes, `winner` is null, `pass` is false and no artifacts are produced.

By default no binaries are returned. Specify `targets` as in `compile` to emit the winning program at O2. Selecting output targets does not change the measurement engine. The JSON dispatcher uses the VM, including in the browser.

For trusted numeric programs only, `node cli.js select examples/select.json --native` measures optimized machine code on the local Windows or Linux x86-64 host. Use at most 64 integer arguments, no console or file operations and an exact decimal string `expected.value` on every case. The runner checks signed results including holdout inputs and rejects native mismatches. Each temporary process has a 3.5 second timeout. This local command starts real code with the caller’s permissions. It cannot be enabled through an input JSON field. [Measurement details](BENCHMARKS.md).

## Compile a program with virtual files

### 1. Declare the task

This example doubles the first reading. A missing input is an expected failure. The request fits on stdin as shown.

```json
{
  "action": "compile",
  "targets": ["windows-x64", "linux-x64"],
  "allowFiles": {"reads": ["in.txt"], "writes": ["out.txt"]},
  "program": {
    "functions": {
      "main": {
        "params": [],
        "body": [
          ["read_numbers", "values", "in.txt"],
          ["write_file", "out.txt", ["mul", ["at", "values", 0], 2]],
          ["return", 0]
        ]
      }
    }
  },
  "cases": [
    {"files": {"in.txt": "1.25"}, "expected": {"exitCode": 0, "files": {"out.txt": "2.5"}}},
    {"files": {}, "expected": {"error": "FILE", "exitCode": 77}}
  ]
}
```

`check` and `compile` inspect every function before optimization, including unused functions and untaken branches. `effects` contains deduplicated `reads`, `writes` and `appends`. The host can set `allowFiles` to a subset of those operation names with lists of exact paths. Missing groups allow nothing. An empty object rejects all file effects. Omitting `allowFiles` skips the restriction. Unexpected paths cause `FILE_DENIED` with `operation`, `path` and `effects` before any tests or emission.

The host should supply trusted expectations and file permissions independently of generated code. This check compares literal strings. It cannot resolve symlinks, aliases, case differences or real working directories. Native binaries inherit OS permissions. Use an isolated environment to run untrusted code.

### 2. Run independent examples

`run`, `verify` and `compile` use fresh in-memory filesystems. In `files`, map exact path strings to UTF-8 strings or byte arrays of integers from 0 to 255. Relative names are keys, so `a` and `./a` are distinct. A successful response includes only files created or changed by the program. Valid UTF-8 is returned as text, other data as byte arrays. No virtual input becomes part of a native binary.

`verify` and `compile` take 1 to 64 cases. Each can include `args` and `files` and must include a nonempty `expected`. Only the fields you supply are compared. Use `stdout` with CRLF line endings, `exitCode` as a number, `value` as the signed decimal string returned by main, or `files` for the entire changed-file map. Use `"files": {}` to assert no writes. To test a runtime error use `error` with the code and optionally `exitCode`. Such a case returns the diagnostic in the result. Earlier output is omitted on a runtime error.

Each result has `index` (zero-based), `pass`, `actual` and `mismatch`. Failures also include `expected`. Structured type errors can carry `function` and a JSON Pointer to the statement in the program, such as `/functions/main/body/0/4/2`. Syntax errors in source text include `line` and `column`. Use these fields for automated repair.

### 3. Consume the binaries

`compile` validates cases in the reference interpreter. It returns `artifacts: []` when a comparison fails. It never runs native code. On success each artifact has the same fields as `emitExe`. The default targets are `windows-x64` and `linux-x64`. Pass a list with one target to request just that binary. `optimize` defaults to true. Use `Buffer.from(artifact.exeBase64, "base64")` to decode either format. Check `format` for `PE32+` or `ELF64`.

`emitExe` emits one executable directly, defaults to Windows and skips tests and file policy. The local `build` CLI writes an image to a new path. `run-files` explicitly uses real files. Neither local command is available through the JSON request API.

## Numeric graph actions

Graphs use `nodes` and `out`. Their separate test format and execution targets are described below.

| Action | Required fields | Optional fields | Successful result besides `ok` |
| --- | --- | --- | --- |
| describe | — | — | version, limits, requests, types, operations, examples |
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
