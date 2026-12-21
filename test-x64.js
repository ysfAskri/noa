"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const {spawnSync} = require("node:child_process");
const noa = require("./noa");
const tuner = require("./tune");
const energy = require("./examples/energy.json");
const emit = (program,variant) => noa.request({action:"emitX64",program,variant});
const execute = process.platform === "win32" && process.arch === "x64" && !process.argv.includes("--static");
const make = (...ops) => ({nodes:[[0,"input",[-32768,-1,0,1,2,32767]],
  ...ops.map((op,i)=>[i+1,op,i])],out:ops.length});
let images = 0, comparisons = 0;

for (const parity of [[],["even"],["odd"]]) {
  for (const square of [[],["square"]]) {
    for (const reduction of ["sum","count"]) {
      const program = make(...parity,...square,reduction);
      const base = emit(program);
      assert.equal(base.ok,true);
      for (const name of base.available) {
        const dll = emit(program,name);
        assert.equal(dll.variant,name);
        const b = Buffer.from(dll.dllBase64,"base64");
        assert.equal(b.length,2048);
        assert.equal(b.toString("ascii",0,2),"MZ");
        assert.equal(b.readUInt16LE(0x84),0x8664);
        assert.equal(b.readUInt16LE(0x98),0x20b);
        assert.equal(b.readUInt32LE(0x98+16),0); // no entrypoint
        assert.equal(b.readUInt32LE(0x98+120),0); // no imports
        assert.equal(b.readUInt32LE(0x188+8),dll.codeBytes);
        assert.equal(b.readUInt32LE(0x188+36),0x60000020); // execute/read only
        assert.equal(b.readUInt32LE(1024+44),0x1000);
        const changed = structuredClone(program);
        changed.nodes[0][2] = [];
        assert.equal(emit(changed,name).dllBase64,dll.dllBase64);
        images++;
      }
      if (!execute) continue;
      const r = tuner.optimize(program,noa,"check");
      const expected = base.available.filter(v => v!=="avx2" || r.avx2);
      assert.deepEqual(r.passing,expected);
      assert.equal(r.checkedInputs,45);
      assert.equal(r.value,noa.run(program));
      comparisons += r.checkedInputs*r.passing.length;
    }
  }
}
assert.equal(emit(energy,"no-such-variant").error.code,"X64_VARIANT");
assert.equal(emit(make("count"),"avx2").error.code,"X64_VARIANT");
assert.equal(emit(make("sort","sum")).error.code,"NATIVE_SHAPE");
assert.equal(emit({nodes:[[0,"input",[-32769]],[1,"sum",0]],out:1}).error.code,"NATIVE_DOMAIN");
assert.equal(emit(require("./examples/composed.json")).error.code,"NATIVE_SHAPE");
assert.equal(noa.request({action:"audit",program:energy,backend:"auto"}).error.code,"BACKEND");
const nested = {defs:{energy:{params:["list"],nodes:[[1,"even",0],[2,"square",1],[3,"sum",2]],out:3}},
  nodes:[[0,"input",[1,2,3]],[1,"energy",0]],out:1};
assert.equal(emit(nested).dllBase64,emit(energy).dllBase64);
console.log(images+" PE image checks passed");
const crossDir = fs.mkdtempSync(path.join(os.tmpdir(),"noa-cross-"));
const crossFile = path.join(crossDir,"scalar.dll");
try {
  const result = spawnSync(process.execPath,[require.resolve("./cli"),"build",
    require.resolve("./examples/energy.json"),crossFile,"scalar"],{encoding:"utf8"});
  assert.equal(result.status,0,result.stdout);
  assert.equal(fs.readFileSync(crossFile).toString("base64"),emit(energy).dllBase64);
} finally {
  if (fs.existsSync(crossFile)) fs.unlinkSync(crossFile);
  fs.rmdirSync(crossDir);
}
if (execute) {
  console.log(comparisons+" native variant/input comparisons passed (single and repeated calls)");
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),"noa-tests-"));
  const old = process.env.NOA_CACHE_DIR;
  process.env.NOA_CACHE_DIR = temp;
  try {
    const first = noa.execute(energy,"auto");
    assert.equal(first.cache,"updated");
    assert.equal(first.value,120);
    assert.ok(first.medianNs[first.winner] === Math.min(...Object.values(first.medianNs)));
    const second = noa.execute(energy,"auto");
    assert.equal(second.cache,"hit");
    assert.equal(second.winner,first.winner);
    assert.equal(second.checkedInputs,1);
    const file = path.join(temp,fs.readdirSync(temp)[0]);
    fs.writeFileSync(file,JSON.stringify({winner:"invalid"}));
    assert.equal(noa.execute(energy,"auto").cache,"updated");
    const another = structuredClone(energy);
    another.nodes[0][2] = [];
    assert.equal(noa.execute(another,"auto").skipped,"empty");
    assert.equal(noa.request({action:"tune",program:energy}).checkedInputs,45);
    const dll = path.join(temp,"example.dll");
    const build = () => spawnSync(process.execPath,[require.resolve("./cli"),"build",
      require.resolve("./examples/energy.json"),dll],{encoding:"utf8"});
    const report = JSON.parse(build().stdout);
    assert.equal(report.value,120);
    assert.equal(fs.readFileSync(dll).toString("base64"),emit(energy,report.winner).dllBase64);
    assert.equal(build().status,1); // never overwrite
    console.log("Native selection, cache recovery and CLI build passed");
  } finally {
    if (old===undefined) delete process.env.NOA_CACHE_DIR;
    else process.env.NOA_CACHE_DIR=old;
    for (const entry of fs.readdirSync(temp)) fs.unlinkSync(path.join(temp,entry));
    fs.rmdirSync(temp);
  }
}
