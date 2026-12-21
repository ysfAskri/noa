#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const noa = require("./noa");

// One JSON request on stdin, or a convenience form for local files.
// stdout is always a single JSON response, including validation failures.
function main(args) {
  const read = file => JSON.parse(fs.readFileSync(file && file !== "-" ? file : 0,"utf8"));
  try {
    if (!args.length) return noa.request(read());
    const [action,file,extra] = args;
    if (action === "describe") return noa.request({action});
    if (action === "synthesize")
      return noa.request({action,cases:read(file),maxDepth:extra === undefined ? undefined : Number(extra)});
    const message = {action,program:read(file)};
    if (action === "run") message.backend = extra;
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
