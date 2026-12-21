"use strict";
// Reuse the deterministic signed int16 distribution of benchmark.c. Only
// compare variants measured here: the harness and calling overhead differ.
const noa = require("./noa");
const program = structuredClone(require("./examples/energy.json"));
let seed = 42;
const data = Array.from({length:4096},() => {
  seed = (1664525*seed+1013904223)>>>0;
  return (seed>>>16)-32768;
});
console.log(require("node:os").cpus()[0].model);
console.log("Windows x64, median ns/pass, alternating batches, 9 rounds per size");
for (const length of [8,256,4096]) {
  program.nodes[0][2] = data.slice(0,length);
  const r = noa.request({action:"tune",program});
  if (!r.ok) throw Error(r.error.message);
  console.log(JSON.stringify({length,winner:r.winner,medianNs:r.medianNs,checked:r.checkedInputs,
    value:r.value,rejected:r.rejected}));
}
