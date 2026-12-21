"use strict";
// End-to-end, in-process timings. Includes validation, planning, and the copy
// into Wasm memory. No trace, CLI startup or JSON parsing. Warm module cache.
const assert = require("node:assert/strict");
const {performance} = require("node:perf_hooks");
const {execute} = require("./noa");
const program = structuredClone(require("./examples/energy.json"));
console.log("Node",process.version,process.platform,process.arch);
console.log("even → square → sum | median µs/run, 9 alternating batches");
for (const length of [8,256,4096]) {
  const values = Array.from({length},(_,i) => i-200);
  program.nodes[0][2] = values;
  const expected = values.filter(x => x%2===0).reduce((a,x) => a+x*x,0);
  const runs = length === 4096 ? 150 : 1000;
  const samples = {js:[],wasm:[]};
  const trial = backend => {
    let total = 0;
    const t = performance.now();
    for (let i=0;i<runs;i++) total += execute(program,backend).value;
    const elapsed = (performance.now()-t)*1000/runs;
    assert.equal(total,expected*runs);
    return elapsed;
  };
  if (!execute(program,"wasm").kernels) throw Error("WebAssembly unavailable");
  for (let round=0;round<12;round++) {
    for (const backend of round%2 ? ["wasm","js"] : ["js","wasm"]) {
      const elapsed = trial(backend);
      if (round>=3) samples[backend].push(elapsed);
    }
  }
  const median = xs => xs.sort((a,b) => a-b)[4];
  const js = median(samples.js), wasm = median(samples.wasm);
  console.log(length,"items | JS",js.toFixed(2),"| Wasm",wasm.toFixed(2),"| JS/Wasm",(js/wasm).toFixed(2));
}
