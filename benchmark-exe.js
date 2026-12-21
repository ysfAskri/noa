"use strict";
// Compare complete processes, including Windows startup and output, using
// only the repository's fixed sample. No external program path is accepted.
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const {performance}=require("node:perf_hooks");
const noa=require("./noa");
const program=fs.readFileSync(path.join(__dirname,"examples/energy.noa"),"utf8");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"noa-benchmark-"));
const count=50000000;
const m=BigInt(count/2);
const expected=String(BigInt.asIntN(64,4n*m*(m+1n)*(2n*m+1n)/6n));
const records=[];
try {
  for (const optimize of [false,true]) {
    const r=noa.request({action:"emitExe",program,optimize});
    if(!r.ok) throw Error(r.error.message);
    const mode=optimize?"O2":"O0",file=path.join(dir,mode+".exe");
    fs.writeFileSync(file,Buffer.from(r.exeBase64,"base64"),{flag:"wx"});
    records.push({mode,file,codeBytes:r.codeBytes,ms:[]});
  }
  for(let i=0;i<13;i++) {
    for(const entry of records) {
      const start=performance.now();
      const p=spawnSync(entry.file,[String(count)],{encoding:"utf8",timeout:15000,windowsHide:true});
      const time=performance.now()-start;
      if(p.status!==0 || p.stdout.trim()!==expected) throw Error("Unexpected result "+p.status+" "+p.stdout);
      if(i>=2) entry.ms.push(time);
    }
    records.reverse();
  }
  console.log(os.cpus()[0].model,"· energy.exe",count,"·",expected);
  for(const entry of records.reverse()) {
    entry.ms.sort((a,b)=>a-b);
    console.log(entry.mode,entry.codeBytes,"code bytes, median",entry.ms[5].toFixed(2),"ms (11 runs)");
  }
} finally {
  for(const entry of records) fs.unlinkSync(entry.file);
  fs.rmdirSync(dir);
}
