"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),{spawnSync}=require("node:child_process");
const noa=require("./noa"),job=require("./examples/select.json"),fix=require("./examples/repair.json");
const request=noa.request;
const read=file=>fs.readFileSync(path.join(__dirname,"examples",file),"utf8");
const native=process.arch==="x64" && ["win32","linux"].includes(process.platform) && !process.argv.includes("--static");
const test=(arg,value)=>({args:[arg],expected:{value:String(value)}});
const compact=program=>{
  const result=request({action:"compact",program});
  assert.equal(result.ok,true,JSON.stringify(result));
  return result.program;
};
const run=(program,args=[])=>request({action:"run",program,args});
const repair=(program,cases,other={})=>request({action:"repair",program,cases,...other});
assert.equal(noa.describe().version,"0.6");
let images=0;
for(const file of fs.readdirSync(path.join(__dirname,"examples")).filter(f=>f.endsWith(".noa"))) {
  const source=read(file),short=compact(source);
  assert(short.startsWith("@") && short.length<source.length);
  assert.equal(compact(short),short);
  assert.equal(compact(request({action:"parse",program:source}).program),short);
  for(const target of ["windows-x64","linux-x64"]) for(const optimize of [false,true]) {
    const emit=program=>request({action:"emitExe",program,optimize,target});
    const result=emit(short);
    assert.ok(result.ok);
    assert.deepEqual(result,emit(source),file);images++;
  }
}
assert.equal(run("@n:=arg(0);s:=0;for i:1..n+1{s+=i}^s",[7]).value,"28");
assert.equal(run("@x:=5;x-=2;x*=3;x/=2;x%=3;^x").value,"1");
assert.equal(run("@fn f(x){^x-1}^f(7)").value,"6");
assert.equal(run("@let x:i8=255;^x").value,"-1");
assert.equal(run("@if 0{^1}else{^4}").value,"4");
for(const expression of ["1-(2-3)","4/(8/4)","2*(3+4)","-(4*5)","1||(0&&1)","(5<6)==(4>=2)","3.75-(-1.25)","-0.0","1e-8"]) {
  const original="fn main(){print("+expression+");}";
  assert.deepEqual(run(compact(original)),run(original));
}
const json={functions:{main:{params:[],body:[["return",["add",-3,4]]]}}};
assert.equal(run(compact(json)).value,"1");
const special='fn main(){print("a } // ^ @ \\"");write_file("β",";\\n");}';
assert.deepEqual(run(compact(special)),run(special));
assert.equal(request({action:"check",program:'@write_file("out",1)',allowFiles:{}}).error.code,"FILE_DENIED");
const sq=[test(3,9),test(5,25)];
assert.equal(repair("@x:=arg(0);^x+x",sq).program,"@x:=arg(0);^x*x");
assert.equal(repair("@n:=arg(0);^n*n",sq).changed,false);
assert.equal(repair("@x:=arg(0);^x+x",sq,{maxAttempts:1}).reason,"BUDGET");
assert.equal(repair("@x:=arg(0);^x+x",sq,{maxAttempts:0}).error.code,"ATTEMPTS");
assert.equal(repair("@x:=arg(0);^x+x",sq,{holdout:[test(7,999)]}).reason,"HOLDOUT");
assert.equal(repair("@x:=arg(0);^x+x",sq,{holdout:[test(7,999)]}).program,undefined);
assert.equal(repair("@x:=arg(0);^x",sq).reason,"NO_MATCH");
assert.equal(repair("@v:=arg(0);^v*v",[]).error.code,"CASES");
assert.equal(repair("@^1/0",[{expected:{exitCode:70}}]).pass,false);
assert.equal(repair("@^1/0",[{expected:{error:"DIV_ZERO"}}]).changed,false);
assert.equal(repair("@^0",[{expected:{value:0}}]).error.code,"CASE");
assert.equal(repair("@^1",[test(0,1)],{holdout:[test(1,2)]}).reason,"HOLDOUT");
assert.equal(repair("@if {",sq).reason,"SYNTAX");
assert.equal(repair("@x:=arg(0) ^x*x",sq).edits[0].kind,"insert");
assert.equal(repair("@x:=arg(0);^(x*x",sq).edits[0].after,")");
assert.equal(repair("fn main(){let x=arg(0);return x*x",sq).edits.length,2);
assert.equal(repair("@cnt:=arg(0);^cmt*cnt",sq).edits[0].kind,"name");
assert.equal(repair("@x:=arg(0);^x+y",sq).edits.length,2);
assert.equal(repair("@n:=arg(0);^n*1.0",[test(7,7)]).edits[0].kind,"cast");
assert.equal(repair('@write_file("extra",1);^1',[test(0,1)],{allowFiles:{}}).error.code,"FILE_DENIED");
const typo={functions:{main:{params:[],body:[["let","x",["arg",0]],["return",["mull","x","x"]]]}}};
const before=JSON.stringify(typo);
assert.ok(repair(typo,sq).pass);
assert.equal(JSON.stringify(typo),before);
assert.equal(request(fix).edits[0].kind,"bound");
const checkRanking=r=>{
  assert.equal(r.pass,true,JSON.stringify(r));
  assert.equal(r.ranking.length,2);
  assert.equal(r.ranking[0].name,r.winner);
  assert(r.ranking[0].medianNs<=r.ranking[1].medianNs);
  assert.equal(r.rejected[0].name,"square");
  assert.equal(r.ranking.find(x=>x.name==="formula").edits[0].after,"add");
  for(const row of r.ranking) {
    assert.equal(row.samplesNs.length,7);
    assert.equal(row.medianNs,[...row.samplesNs].sort((a,b)=>a-b)[3]);
    assert(row.medianNs>0);
  }
  assert.equal(run(r.program,[13]).value,"91");
};
const selected=request({...job,targets:["linux-x64","windows-x64"]});
checkRanking(selected);
assert.equal(selected.engine,"vm");
assert.deepEqual(selected.artifacts.map(a=>a.format),["ELF64","PE32+"]);
assert.equal(request({...job,repair:false}).ranking.length,1);
assert.equal(request({...job,candidates:[job.candidates[0],job.candidates[0]]}).error.code,"CANDIDATES");
assert.equal(request({...job,engine:"native"}).error.code,"ENGINE");
const none={...job,repair:false,candidates:job.candidates.slice(1),targets:["windows-x64"]};
assert.equal(request(none).winner,null);
assert.deepEqual(request(none).artifacts,[]);
const veto=request({...job,holdout:[test(999,1)]});
assert.equal(veto.pass,false);
assert.equal(veto.rejected[0].reason,"HOLDOUT");
const io={name:"io",program:'@write_file("never.txt",1);^0'};
const denied=request({...job,candidates:[job.candidates[0],io]});
assert.equal(denied.rejected[0].reason,"FILE_DENIED");
const cli=(input,...args)=>spawnSync(process.execPath,[path.join(__dirname,"cli.js"),...args],
  {input:JSON.stringify(input),encoding:"utf8",timeout:30000,windowsHide:true});
assert.equal(cli(none).status,2);
assert.equal(cli({...job,cases:[]}).status,1);
assert.equal(JSON.parse(cli(job).stdout).engine,"vm");
if(native) {
  const r=cli(job,"select","-","--native");
  assert.equal(r.status,0,r.stderr+r.stdout);
  const data=JSON.parse(r.stdout);
  checkRanking(data);
  assert.equal(data.engine,process.platform==="linux"?"linux-x64":"windows-x64");
  const runner=require("./measure-program");
  for(const p of [io.program,'@if 0{a:=read_file("no")}^0','@fn f(){print(1)}^0'])
    assert.throws(()=>runner.measure(p,[test(0,0)],[]),{code:"NATIVE_IO"});
  assert.throws(()=>runner.measure("@^42",[test(0,43)],[]),{code:"NATIVE_MISMATCH"});
  assert.throws(()=>runner.measure("@^42",[{expected:{exitCode:42}}],[]),{code:"NATIVE_CASE"});
  const signed=runner.measure("@^arg(0)",[test("-9223372036854775808","-9223372036854775808")],[]);
  assert.equal(signed.samplesNs.length,7);
  console.log(data.engine,data.ranking.map(r=>[r.name,r.medianNs]),"ns per suite");
}
console.log(images+" identical native images, compact syntax, bounded repair, holdout and selection OK");
