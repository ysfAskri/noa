"use strict";
// Native compilation and tuning are local, opt-in operations. No program
// literal, cache field or external binary is used as executable input.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const {createHash} = require("node:crypto");
const {spawnSync} = require("node:child_process");
const x64 = require("./x64");
const native = require("./native");

function fail(code,message) {
  throw Object.assign(Error(message),{code});
}

function fixtures(program,slot,vm,full) {
  const tests = [[slot.args[0],vm.run(program)]];
  if (!full) return tests;
  const copy = structuredClone(program);
  const input = copy.nodes.find(row => row[0] === slot.id);
  function add(data) {
    input[2] = data;
    tests.push([data,vm.run(copy)]);
  }
  const edges = [-32768,-32768,-32767,-2,-1,0,1,2,32766,32767];
  for (let n=0;n<=33;n++) add(Array.from({length:n},(_,i) => edges[i%edges.length]));
  add(Array(4096).fill(-32768));
  add(Array(4096).fill(32767));
  let seed = 42;
  for (const n of [63,64,65,255,256,257,4095,4096]) {
    add(Array.from({length:n},() => {
      seed = (Math.imul(seed,1664525)+1013904223)>>>0;
      return (seed>>>16)-32768;
    }));
  }
  return tests;
}

function profilePath(input,images) {
  // Shape, exact size and parity predictability affect the winning loop.
  let odd = 0, flips = 0;
  input.forEach((v,i) => {
    odd += v & 1;
    if (i) flips += (v^input[i-1]) & 1;
  });
  const n = input.length;
  const bucket = count => Math.floor(count*8/Math.max(1,n));
  const signature = [1,process.arch,os.release(),os.cpus()[0]?.model,n,bucket(odd),bucket(flips),images];
  const key = createHash("sha256").update(JSON.stringify(signature)).digest("hex");
  return path.join(process.env.NOA_CACHE_DIR || ".noa-cache",key+".json");
}

function readWinner(file,images) {
  try {
    const {winner} = JSON.parse(fs.readFileSync(file,"utf8"));
    return typeof winner === "string" && Object.hasOwn(images,winner) ? winner : null;
  } catch { return null; }
}

function persist(file,result) {
  try {
    fs.mkdirSync(path.dirname(file),{recursive:true});
    const tmp = file+"."+process.pid+"."+Date.now();
    fs.writeFileSync(tmp,JSON.stringify({winner:result.winner,medianNs:result.medianNs}),{flag:"wx"});
    fs.renameSync(tmp,file);
    return true;
  } catch { return false; } // A read-only directory should not prevent execution.
}

function measure(images,tests,cached,checkOnly) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"noa-"));
  const files = [];
  try {
    for (const [name,bytes] of Object.entries(images)) {
      const file = path.join(dir,name+".dll");
      fs.writeFileSync(file,Buffer.from(bytes,"base64"),{flag:"wx"});
      files.push(file);
    }
    const script = path.join(__dirname,"measure.py");
    const options = {cwd:dir,windowsHide:true,timeout:30000,encoding:"utf8",
      input:JSON.stringify({variants:Object.keys(images),tests,cached,checkOnly})};
    let child = spawnSync("python",["-I",script],options);
    if (child.error?.code === "ENOENT") child = spawnSync("py",["-3","-I",script],options);
    if (child.error) fail("NATIVE_WORKER",child.error.message);
    let response;
    try { response = JSON.parse(child.stdout); }
    catch { fail("NATIVE_WORKER","Python x64 requis. Code de sortie : "+child.status); }
    if (child.status !== 0 || response.error) fail("NATIVE_WORKER",response.error || "Erreur native");
    return response;
  } finally {
    for (const file of files) fs.unlinkSync(file);
    fs.rmdirSync(dir);
  }
}

function optimize(program,vm,mode="auto") {
  if (process.platform !== "win32" || process.arch !== "x64")
    fail("PLATFORM","Windows x64 requis pour exécuter les DLL NØA");
  const plan = vm.compile(program), spec = native.lower(plan);
  const images = Object.fromEntries(x64.variants(spec).map(v => [v,x64.emit(spec,v).dllBase64]));
  const file = profilePath(plan[0].args[0],images);
  const winner = mode === "auto" && readWinner(file,images);
  if (winner) {
    const response = measure({[winner]:images[winner]},fixtures(program,plan[0],vm,false),true,false);
    if (response.winner) return {...response,backend:"x64",cache:"hit"};
  }
  const result = measure(images,fixtures(program,plan[0],vm,true),false,mode==="check");
  if (!result.winner) fail("NATIVE_MISMATCH","Aucune variante valide");
  const cache = mode === "check" ? "off" : persist(file,result) ? "updated" : "unavailable";
  return {...result,backend:"x64",cache};
}
module.exports = {optimize};
