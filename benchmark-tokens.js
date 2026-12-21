"use strict";
// Optional development tool. npm install --no-save --package-lock=false gpt-tokenizer@3.4.0
const {encode}=require("gpt-tokenizer/encoding/o200k_base");
const fs=require("node:fs"),path=require("node:path");
const {compact}=require("./compact"),{parse}=require("./program");
const count=s=>encode(s).length;
const dir=path.join(__dirname,"examples");
const data=fs.readdirSync(dir).filter(f=>f.endsWith(".noa")).sort().map(file=>{
  const source=fs.readFileSync(path.join(dir,file),"utf8").replace(/\r\n/g,"\n").trim();
  const tree=parse(source);
  return {file,json:count(JSON.stringify(tree)),source:count(source),compact:count(compact(tree).program)};
});
const totals={file:"TOTAL"};
for(const k of ["json","source","compact"]) totals[k]=data.reduce((s,r)=>s+r[k],0);
console.table([...data,totals]);
for(const k of ["json","source"]) console.log("o200k_base vs "+k+": "+(100-100*totals.compact/totals[k]).toFixed(1)+"% fewer tokens");
