#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const noa = require("./noa");

// One JSON request on stdin, or a convenience form for local files.
// stdout is always a single JSON response, including validation failures.
function main(args) {
  const text = file => fs.readFileSync(file && file !== "-" ? file : 0,"utf8").replace(/^\uFEFF/,"");
  const read = file => JSON.parse(text(file));
  try {
    if (!args.length) return noa.request(read());
    const at=args.indexOf("--target");
    let target;
    if (at>=0) {
      target=args[at+1];
      if(!["linux-x64","windows-x64"].includes(target)) return {ok:false,error:{code:"TARGET",message:"windows-x64 or linux-x64"}};
      args.splice(at,2);
    }
    const [action,file,extra,variant="auto"] = args;
    if (action === "describe") return noa.request({action});
    if (action === "guide") return noa.request({action,terse:args.includes("--terse"),
      task:file===undefined||file==="--terse"?undefined:text(file)});
    if (action==="select" || (action==="repair" && !extra)) {
      const job={...read(file),action};
      if(target) job.targets=[target];
      if(action==="select" && extra==="--native")
        return {ok:true,...noa.select(job,require("./measure-program"))};
      if(extra) return {ok:false,error:{code:"ARGS",message:"Expected --native"}};
      return noa.request(job);
    }
    if (action === "synthesize")
      return noa.request({action,cases:read(file),maxDepth:extra === undefined ? undefined : Number(extra)});
    const message = {action,program:/\.(noa|noac)$/i.test(file) ? text(file) : read(file)};
    if(action==="pack" && extra==="--tokens") {
      let encode;
      try { ({encode}=require("gpt-tokenizer/encoding/o200k_base")); }
      catch {return {ok:false,error:{code:"TOKENIZER",message:"Install gpt-tokenizer@3.4.0 to use --tokens"}};}
      return {ok:true,...require("./compact").pack(message.program,s=>encode(s).length),encoding:"o200k_base"};
    }
    if (action==="run-files") {
      const host={
        read(path){if(fs.statSync(path).size>1048576) throw Error("File too large");return fs.readFileSync(path);},
        write(path,data,append){fs.writeFileSync(path,data,{flag:append?"a":"w"});}
      };
      return {ok:true,...require("./program").run(message.program,args.slice(2),{},host)};
    }
    if (action === "build" && (target || /\.(exe|elf)$/i.test(extra))) {
      if(!extra) return {ok:false,error:{code:"ARGS",message:"Output path required"}};
      target=target??(/\.elf$/i.test(extra)?"linux-x64":"windows-x64");
      if (!["auto","O0","O2"].includes(variant)) return {ok:false,error:{code:"ARGS",message:"Expected O0 or O2"}};
      const {exeBase64,...report} = noa.request({action:"emitExe",program:message.program,optimize:variant!=="O0",target});
      if (!report.ok) return report;
      fs.writeFileSync(extra,Buffer.from(exeBase64,"base64"),{flag:"wx",mode:0o755});
      return {...report,file:extra};
    }
    if (action==="emitExe") {message.optimize=extra!=="O0";message.target=target;}
    if (action === "emitX64") message.variant = extra;
    if (action === "build") {
      if (!extra || !/\.dll$/i.test(extra)) return {ok:false,error:{code:"ARGS",message:"Output .exe, .elf, .dll or --target required"}};
      const report = variant === "auto"
        ? noa.request({action:"run",program:message.program,backend:"auto"})
        : {ok:true,winner:variant,cache:"off",skipped:"cross-compile"};
      if (!report.ok) return report;
      const binary = noa.request({action:"emitX64",program:message.program,variant:report.winner});
      if (!binary.ok) return binary;
      fs.writeFileSync(extra,Buffer.from(binary.dllBase64,"base64"),{flag:"wx"});
      return {...report,file:extra,codeBytes:binary.codeBytes,target:binary.target};
    }
    if (action === "run") {
      if (typeof message.program==="string" || message.program?.functions) message.args=args.slice(2);
      else message.backend = extra;
    }
    if (action === "factor") message.name = extra;
    if (action === "compile" && target) message.targets=[target];
    if (action === "patch" || action === "verify" || action === "compile" || action==="repair") {
      if (!extra) return {ok:false,error:{code:"ARGS",message:"Provide a second JSON file"}};
      message[action === "patch" ? "edits" : "cases"] = read(extra);
    }
    return noa.request(message);
  } catch (e) {
    return {ok:false,error:{code:e instanceof SyntaxError ? "JSON" : "IO",...e,message:e.message}};
  }
}
const response = main(process.argv.slice(2));
process.stdout.write(JSON.stringify(response)+"\n");
process.exitCode = !response.ok ? 1 : response.pass === false ? 2 : 0;
