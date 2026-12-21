"use strict";
// Print a standalone differential test translation unit on stdout.
// Compile the result with a C compiler, with or without AVX2.
const noa = require("./noa");
const programs = [];
for (const filter of [[],["even"],["odd"]]) {
  for (const square of [[],["square"]]) {
    for (const reduction of ["sum","count"]) {
      const ops = [...filter,...square,reduction];
      const p = {nodes:[[0,"input",[]],...ops.map((op,i)=>[i+1,op,i])],out:ops.length};
      const response = noa.request({action:"emitC",program:p});
      if (!response.ok) throw Error(response.error.message);
      console.log("#define noa_run kernel_"+programs.length);
      console.log(response.source);
      console.log("#undef noa_run");
      programs.push(p);
    }
  }
}

console.log("#include <stdio.h>\nint main(void) {");
function check(values) {
  console.log("  { static const int16_t input[] = {"+(values.join(",") || "0")+"};");
  programs.forEach((p,i) => {
    p.nodes[0][2] = values;
    const expected = noa.run(p);
    console.log("    if (kernel_"+i+"(input,"+values.length+") != "+expected+"LL) return "+(i+1)+";");
  });
  console.log("  }");
}
const edges = [-32768,-32768,-32767,-2,-1,0,1,2,32766,32767];
for (let size=0;size<=33;size++) check(Array.from({length:size},(_,i)=>edges[i%edges.length]));
// Every int16 value occurs at least once in a full-size batch.
for (let start=-32768;start<32768;start+=4096) check(Array.from({length:4096},(_,i)=>start+i));
console.log('  puts("600 native comparisons OK"); return 0;\n}');
