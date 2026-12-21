const assert = require("node:assert/strict");
const {compile,steps,run} = require("./noa");
const calc = (nodes,out=nodes.at(-1)[0])=>run({nodes,out});
const input=[0,"input",[1,2,3,4,5,6,7,8]];
for(const [op,val] of [["even",120],["odd",84]])assert.equal(calc([[3,"sum",2],[2,"square",1],input,[1,op,0]],3),val);
assert.equal(calc([input,[1,"sum",0],[2,"count",0],[3,"div",1,2]]),4.5);
assert.equal(calc([[0,"input",100],[1,"input",1.2],[2,"mul",0,1],[3,"input",15],[4,"sub",2,3]]),105);
assert.deepEqual(calc([[0,"input",[14,-1,2]],[1,"sort",0]]),[-1,2,14]);
assert.deepEqual(calc([[0,"input",[-3,1.5,2]],[1,"odd",0]]),[-3]);
assert.equal(calc([[0,"input",[]],[1,"sum",0]]),0);
assert.equal(calc([[0,"input",3],[1,"add",0,0]]),6);
for(const [nodes,msg] of [
[[input,input],/répété/],[[[1,"sum",5]],/absente/],[[[1,"square",1]],/Cycle/],
[[input,[2,"bad",0]],/inconnue/],[[input,[1,"add",0,0]],/nombre attendu/],
[[[0,"input",0],[1,"div",0,0]],/zéro/],[[input,[1,"input",0]],/contribuent/],
[[input,[1,"sum"]],/arguments/],[[[0,"input",[1e200]],[1,"square",0]],/finis/]
])assert.throws(()=>calc(nodes),msg);
console.log("17 tests OK");
require("./test-v2");
