"use strict";
// CLI-only native runner for trusted numeric programs. Never called by stdin,
// the public JSON request dispatcher, the browser or a generic "run" action.
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const lang=require("./program"),exe=require("./exe");
const engine=process.platform==="linux"?"linux-x64":"windows-x64";
function reject(code,message,extra={}) {throw Object.assign(Error(message),{code,...extra});}
function measure(program,cases,holdout) {
  if(process.arch!=="x64" || !["win32","linux"].includes(process.platform))
    reject("PLATFORM","Windows x64 ou Linux x64 requis");
  function inspect(x) {
    if(!Array.isArray(x)) return;
    if(["print","printF","text","write"].includes(x[0]) || (x[0]==="new" && x[3].startsWith("read_")))
      reject("NATIVE_IO","Mesure native réservée aux calculs sans console ni fichiers");
    x.forEach(inspect);
  }
  for(const fn of lang.prepare(program,false).table.values()) inspect(fn.body);
  const tests=[...cases,...holdout];
  for(const t of tests) {
    if(typeof t.expected.value!=="string" || t.expected.error!==undefined ||
       !/^-?\d{1,20}$/.test(t.expected.value) || Object.keys(t.files??{}).length ||
       (t.args?.length??0)>64 || (t.args??[]).some(a=>!(Number.isSafeInteger(a) ||
         (typeof a==="string" && /^[+-]?\d{1,20}$/.test(a)))))
      reject("NATIVE_CASE","Chaque cas doit fournir expected.value et des arguments entiers, sans fichier ni erreur");
  }
  const image=exe.compile(program,true,engine,true);
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),"noa-measure-"));
  const file=path.join(cwd,"measure.exe");
  const samples=Array(7).fill(0),batches=[];
  try {
    fs.writeFileSync(file,Buffer.from(image.exeBase64,"base64"),{mode:0o700,flag:"wx"});
    for(const [index,t] of tests.entries()) {
      const r=spawnSync(file,(t.args??[]).map(String),{cwd,encoding:"utf8",timeout:3500,maxBuffer:16384,windowsHide:true});
      if(r.error || r.status!==0) reject("NATIVE_RUN","Mesure impossible",{index,status:r.status,cause:r.error?.code});
      const [hz,value,...data]=r.stdout.trim().split(/\r?\n/);
      if(value!==t.expected.value)
        reject("NATIVE_MISMATCH","Résultat natif incorrect",{index,expected:t.expected.value,actual:value});
      if(!(Number(hz)>0) || data.length!==14 || data.some(x=>!/^\d+$/.test(x)||Number(x)<=0))
        reject("NATIVE_CLOCK","Mesure d’horloge invalide",{index});
      if(index>=cases.length) continue;
      const counts=[];
      for(let i=0;i<7;i++) {
        const batch=Number(data[2*i]),ticks=Number(data[2*i+1]);
        counts.push(batch);
        samples[i]+=ticks*1e9/Number(hz)/batch;
      }
      batches.push(counts);
    }
  } finally {
    if(fs.existsSync(file)) fs.unlinkSync(file);
    fs.rmdirSync(cwd);
  }
  const samplesNs=samples.map(v=>Number(v.toFixed(2)));
  return {samplesNs,batches,medianNs:[...samplesNs].sort((a,b)=>a-b)[3]};
}
module.exports={engine,measure};
