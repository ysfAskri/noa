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
    const [action,file,extra,variant="auto"] = args;
    if (action === "describe") return noa.request({action});
    if (action === "synthesize")
      return noa.request({action,cases:read(file),maxDepth:extra === undefined ? undefined : Number(extra)});
    const message = {action,program:/\.noa$/i.test(file) ? text(file) : read(file)};
    if (action === "build" && /\.exe$/i.test(extra)) {
      if (!["auto","O0","O2"].includes(variant)) return {ok:false,error:{code:"ARGS",message:"Expected O0 or O2"}};
      const {exeBase64,...report} = noa.request({action:"emitExe",program:message.program,optimize:variant!=="O0"});
      if (!report.ok) return report;
      fs.writeFileSync(extra,Buffer.from(exeBase64,"base64"),{flag:"wx"});
      return {...report,file:extra};
    }
    if (action==="emitExe") message.optimize=extra!=="O0";
    if (action === "emitX64") message.variant = extra;
    if (action === "build") {
      if (!extra || !/\.dll$/i.test(extra)) return {ok:false,error:{code:"ARGS",message:"Output .exe or .dll required"}};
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
    if (action === "patch" || action === "verify") {
      if (!extra) return {ok:false,error:{code:"ARGS",message:"Provide a second JSON file"}};
      message[action === "patch" ? "edits" : "cases"] = read(extra);
    }
    return noa.request(message);
  } catch (e) {
    return {ok:false,error:{code:e instanceof SyntaxError ? "JSON" : "IO",message:e.message}};
  }
}
const response = main(process.argv.slice(2));
process.stdout.write(JSON.stringify(response)+"\n");
process.exitCode = !response.ok ? 1 : response.pass === false ? 2 : 0;
