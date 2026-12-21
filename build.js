"use strict";
const fs = require("node:fs");
const path = require("node:path");
const read = file => fs.readFileSync(path.join(__dirname,file),"utf8").replace(/\r\n/g,"\n");
const examples = [
  require("./examples/energy.json"),
  require("./examples/repeated.json"),
  require("./examples/composed.json"),
  {nodes:[[0,"input",100],[1,"input",1.2],[2,"mul",0,1],[3,"input",15],[4,"sub",2,3]],out:4},
  {nodes:[[0,"input",[42,7,15,-3,8]],[1,"sort",0]],out:1},
  {nodes:[[0,"input",[10,14,18]],[1,"sum",0],[2,"count",0],[3,"div",1,2]],out:3}
];
const app = read("app.js")
  .replace("/*EXAMPLES*/", () => JSON.stringify(examples))
  .replace("/*TRAINING*/", () => JSON.stringify(require("./examples/learn.json")));
const samples = Object.fromEntries(["mean","heap","copy","energy","fib","gcd","sort","fizzbuzz"].map(id =>
  [id,read("examples/"+id+".noa")]));
const studio = read("studio.js").replace("/*PROGRAMS*/", () => JSON.stringify(samples).replaceAll("<","\\u003c"));
const lab = read("lab.js").replace("/*SELECT*/", () => JSON.stringify(require("./examples/select.json")).replaceAll("<","\\u003c"));
const html = read("template.html")
  .replace("/*CORE*/", () => ["wasm.js","native.js","x64.js","stdlib.js","program.js","pe.js","elf.js","system.js","exe.js","compact.js","agents.js","noa.js"].map(read).join("\n"))
  .replace("/*APP*/", () => app+"\n"+studio+"\n"+lab);
fs.writeFileSync(path.join(__dirname,"NOA.html"),html);
