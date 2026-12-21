![NØA — a four-node graph computing the mean of 10, 14 and 18](graph.svg)

<div align="center">

**Write a program as a graph. Watch every value flow through it.**

[Download the playground](https://github.com/ysfAskri/noa/raw/refs/heads/main/NOA.html) · [Read the engine](noa.js) · [Guide en français](README.fr.md)

</div>

## What if an AI could edit one node at a time?

NØA is a tiny experimental programming language for exploring that question. A program is a JSON graph. Each operation has a stable ID, so a tool can change one operation, validate the graph and inspect the resulting trace. The runtime works offline with **11 operations, zero dependencies and no model required**.

## Try it in 30 seconds

1. Save [NOA.html](https://github.com/ysfAskri/noa/raw/refs/heads/main/NOA.html) and open it in a browser. The interface is in French.
2. The first graph squares the even numbers from 1 through 8 and adds them up. You should see **120**.
3. Replace `"even"` with `"odd"` and press **Ctrl + Enter**. The result changes to **84**.
4. Click **Pas à pas** to replay the graph one node at a time. **Exporter** saves your program as JSON.

## Put the answer first

This program calculates a mean. The division is listed first and runs last. Both branches share node 0, which runs once.

```json
{
  "nodes": [
    [3, "div", 1, 2],
    [0, "input", [10, 14, 18]],
    [1, "sum", 0],
    [2, "count", 0]
  ],
  "out": 3
}
```

Save the snippet as `mean.json` and choose **Importer** in the playground. Or run it with Node.js from the repository root.

```js
const noa = require("./noa.js");
const program = require("./mean.json");

for (const { id, op, value } of noa.steps(program)) {
  console.log(id, op, value);
}
```

```text
0 input [ 10, 14, 18 ]
1 sum 42
2 count 3
3 div 14
```

Use `noa.compile(program)` to inspect the validated execution plan or `noa.run(program)` to get just the answer.

## The entire instruction set

Each row holds an ID, an operation and its arguments. Only `input` takes a literal. Every other argument points to another node by ID. The `out` field selects the result.

| Operation | Takes | Returns |
| --- | --- | --- |
| `input` | Number or list of numbers | The supplied value |
| `even` · `odd` | List | Matching integers |
| `square` · `sort` | List | Squares or ascending values |
| `sum` · `count` | List | Total or length |
| `add` · `sub` · `mul` · `div` | Two numbers | Arithmetic result in argument order |

The compiler rejects cycles, missing references, duplicate IDs, type mismatches and nodes that cannot reach the output. The VM runs sequentially and stops on division by zero or a non-finite result.

**Prototype limits** · 64 nodes per graph, 4,096 numbers per list and JavaScript floating-point precision. Whether graph edits make AI-generated programs more reliable is an open question.

## Develop locally

```sh
git clone https://github.com/ysfAskri/noa.git
cd noa
node test.js
node build.js
```

Edit [noa.js](noa.js) for the VM or [template.html](template.html) for the playground. Run the build again to regenerate the standalone HTML file.

## Next experiment

Can we turn a recurring subgraph like `even → square → sum` into a reusable operation while keeping every intermediate value inspectable? If you have a graph that would benefit from this, [share an example](https://github.com/ysfAskri/noa/issues/new) with its inputs and expected output.
