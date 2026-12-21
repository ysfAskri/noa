"use strict";
const assert = require("node:assert/strict");
const {spawnSync} = require("node:child_process");
const n = require("./noa");
const repeated = require("./examples/repeated");
const composed = require("./examples/composed");
const energy = require("./examples/energy");
const cases = require("./examples/learn");
const graph = (nodes,defs={}) => ({nodes,defs,out:nodes.at(-1)[0]});
const chain = (x,...ops) => graph([[0,"input",x],...ops.map((op,i)=>[i+1,op,i])]);
const call = (action,program,args={}) => n.request({action,program,...args});
const error = (action,program,code,args) => assert.equal(call(action,program,args).error.code,code);
let tests = 0;
function test(name,fn) {
  try { fn(); tests++; }
  catch(e) { console.error(name); throw e; }
}

test("factor discovers repeated pipelines with different data",()=>{
  const {program,extracted} = n.factor(repeated,"evenEnergy");
  assert.deepEqual(program,composed);
  assert.deepEqual(extracted.calls,[3,7]);
  assert.equal(repeated.nodes.length,9);
  assert.equal(n.run(program),120);
  assert.equal(n.factor(program).extracted,null);
  assert.deepEqual([...n.steps(program)].map(x=>x.id),[0,"3/1","3/2","3/3",3,4,"7/1","7/2","7/3",7,8]);
});
test("factor respects DAG sharing and parameter order",()=>{
  const p = graph([[0,"input",[1,2]],[1,"input",[3,5]],[2,"sum",0],[3,"count",0],[4,"div",2,3],
    [5,"sum",1],[6,"count",1],[7,"div",5,6],[8,"sub",7,4]]);
  const factored = n.factor(p,"mean");
  assert.equal(n.run(factored.program),2.5);
  assert.deepEqual(factored.program.defs.mean.params,["list"]);
  const shared = {...p,nodes:[...p.nodes,[9,"add",8,5]],out:9};
  assert.equal(n.factor(shared).extracted,null);
});
test("nested calls, local IDs and immutable trace data",()=>{
  const p = graph([[7,"input",[3,4]],[4,"twice",7]],{
    twice:{params:["list"],nodes:[[1,"total",0],[2,"add",1,1]],out:2},
    total:{params:["list"],nodes:[[1,"sum",0]],out:1}
  });
  const steps = n.steps(p);
  steps.next().value.value.push(9);
  const rest = [...steps];
  assert.equal(rest[0].id,"4/1/1");
  assert.equal(rest.at(-1).value,14);
});
test("recursive and oversized expansions fail before execution",()=>{
  const def = name=>({params:["num"],nodes:[[1,name,0],[2,name,1],[3,"add",1,2]],out:3});
  const p = graph([[0,"input",1],[1,"a",0]],{a:def("b"),b:def("a")});
  error("check",p,"RECURSION");
  p.defs = {a:def("d0")};
  for(let i=0;i<10;i++) p.defs["d"+i]=def("d"+(i+1));
  p.defs.d10={params:["num"],nodes:[[1,"add",0,0]],out:1};
  error("check",p,"STEP_LIMIT");
});
test("names, parameter types, arity, unknown references",()=>{
  error("check",{...energy,defs:{sum:{}}},"BAD_NAME");
  error("check",{...energy,defs:{constructor:{}}},"BAD_NAME");
  error("check",{...energy,defs:{wrong:{params:["str"]}}},"PARAMS");
  error("check",graph([[0,"input",2],[1,"evenEnergy",0]],composed.defs),"TYPE");
  error("check",graph([[0,"evenEnergy"]],composed.defs),"ARITY");
  const e=call("check",graph([[3,"sum",42]])).error;
  assert.equal(e.code,"REF"); assert.equal(e.ref,42); assert.equal(e.id,3);
  error("check",chain(Array(4097).fill(0)),"LIST_LIMIT");
});
test("typed atomic patch, stale edits, and repairs",()=>{
  const edits = require("./examples/to-odd");
  const updated = n.patch(composed,edits);
  assert.equal(n.run(updated),84); assert.equal(n.run(composed),120);
  error("patch",updated,"CONFLICT",{edits});
  error("patch",composed,"CONFLICT",{edits:[...edits,...edits]});
  error("patch",composed,"CYCLE",{edits:[{id:8,op:"add",args:[8,3]}]});
  const invalid = chain(5,"count");
  assert.equal(n.run(n.patch(invalid,[{id:0,op:"input",args:[[1,2]]}])),2);
});
test("example synthesis reports ties and respects depth",()=>{
  const result = n.synthesize(cases);
  assert.equal(result.matchCount,2); assert.equal(result.tried,126);
  assert.equal(n.verify(result.program,cases).pass,true);
  assert.equal(n.verify(composed,require("./examples/cases")).pass,true);
  assert.equal(n.verify(composed,[{inputs:{},expected:0}]).pass,false);
  error("synthesize",null,"NO_MATCH",{cases,maxDepth:2});
  error("synthesize",null,"DEPTH",{cases,maxDepth:8});
  error("synthesize",null,"CASE",{cases:[{inputs:{0:1},expected:2}]});
  assert.equal(n.synthesize([{inputs:{0:[9,7]},expected:[7,9]}]).program.nodes[1][1],"sort");
});
test("audit finds first counterexample and caps enumeration",()=>{
  const d = {id:0,values:[-2,-1,0,1,2],maxLength:4};
  assert.equal(n.audit(energy,energy,d,"wasm").tested,781);
  const wrong = chain([],"odd","square","sum");
  assert.deepEqual(n.audit(wrong,energy,d).counterexample,{input:[-2],expected:4,actual:0});
  error("audit",energy,"DOMAIN_LIMIT",{reference:energy,domain:{...d,maxLength:8}});
});
test("wasm shared intermediates, mixed calls and fallback",()=>{
  assert.equal(n.execute(composed,"wasm").kernels,2);
  assert.equal(n.execute(chain([2,1],"sort"),"wasm").backend,"js");
  const p=graph([[0,"input",[1,2,4]],[1,"even",0],[2,"sum",1],[3,"count",1],[4,"div",2,3]]);
  assert.equal(n.run(p,"wasm"),3);
  assert.equal(n.execute(p,"wasm").kernels,2);
  const over=chain([1e300],"square","odd","sum");
  const err=call("run",over,{backend:"wasm"}).error;
  assert.equal(err.id,1); assert.equal(err.code,"NON_FINITE");
  error("run",energy,"BACKEND",{backend:"unknown"});
});
test("native target range, input types and unsupported shapes",()=>{
  const emitted=call("emitC",energy);
  assert.equal(emitted.contract.maxAbs,2**42);
  assert.match(emitted.source,/_mm256_madd_epi16/);
  assert.equal(call("emitC",chain([-32768,32767],"sum")).avx2,false);
  error("emitC",chain([32768],"sum"),"NATIVE_DOMAIN");
  error("emitC",chain([1.5],"sum"),"NATIVE_DOMAIN");
  error("emitC",chain([2],"square","square","sum"),"NATIVE_SHAPE");
  error("emitC",composed,"NATIVE_SHAPE");
});
test("CLI handles JSON requests, invalid input and test failures",()=>{
  function cli(input,status) {
    const child=spawnSync(process.execPath,[require.resolve("./cli")],{input,encoding:"utf8"});
    assert.equal(child.status,status); return JSON.parse(child.stdout);
  }
  assert.equal(cli("{",1).error.code,"JSON");
  assert.equal(cli(JSON.stringify({action:"run",program:energy}),0).value,120);
  assert.equal(cli(JSON.stringify({action:"verify",program:energy,cases:[{inputs:{},expected:0}]}),2).pass,false);
});
let comparisons=0;
test("differential checks across all short fused pipelines",()=>{
  const inputs=[[],[-0,0,1,-1,2,-2,1.5,-1.5,Number.MIN_VALUE,Number.MAX_SAFE_INTEGER,Number.MAX_VALUE],
    Array.from({length:4096},(_,i)=>(i-1500)/2),[1e200,-1e200,0.25,3,7]];
  function check(ops) {
    for(const input of inputs) for(const end of ["sum","count"]) {
      const p=chain(input,...ops,end);
      const js=call("run",p), wasm=call("run",p,{backend:"wasm"});
      assert.equal(wasm.ok,js.ok);
      if(js.ok) { assert.equal(wasm.kernels,1); assert.equal(wasm.value,js.value); }
      else assert.deepEqual(wasm.error,js.error);
      comparisons++;
    }
    if(ops.length<4) for(const op of ["even","odd","square"]) check([...ops,op]);
  }
  check([]);
});
console.log(tests+" extension tests OK · "+comparisons+" JS/Wasm comparisons");
