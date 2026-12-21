"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {spawnSync}=require("node:child_process");
const noa=require("./noa");
const target=process.platform==="linux"?"linux-x64":"windows-x64";
const native=["linux","win32"].includes(process.platform) && process.arch==="x64" && !process.argv.includes("--static");
const source=id=>fs.readFileSync(path.join(__dirname,"examples",id+".noa"),"utf8");
const check=(program,files={})=>noa.request({action:"run",program,files});
const bytes=v=>Buffer.from(v);
let runs=0,images=0;
function test(program,output,files={},writes={},status=0) {
  const ref=check(program,files);
  const ir=noa.request({action:"parse",program});
  assert.equal(ir.ok,true,JSON.stringify(ir));
  if(!ref.ok) {
    assert.equal(ref.error.exitCode,status,JSON.stringify(ref.error));
  } else {
    assert.equal(ref.exitCode,status);
    assert.equal(ref.stdout,output.replace(/\n/g,"\r\n"));
    assert.deepEqual(ref.files??{},writes);
  }
  for(const optimize of [false,true]) {
    const message={action:"emitExe",program,optimize,target};
    const binary=noa.request(message);
    assert.equal(binary.ok,true,JSON.stringify(binary.error));
    assert.deepEqual(binary,noa.request({...message,program:JSON.parse(JSON.stringify(ir.program))}));
    assert.equal(binary.target,target);
    images++;
    if (!native) continue;
    const cwd=fs.mkdtempSync(path.join(os.tmpdir(),"noa-v5-"));
    try {
      const file=path.join(cwd,"test.exe");
      fs.writeFileSync(file,Buffer.from(binary.exeBase64,"base64"),{mode:0o755});
      for (const [k,v] of Object.entries(files)) fs.writeFileSync(path.join(cwd,k),bytes(v));
      const result=spawnSync(file,[],{cwd,timeout:5000,windowsHide:true,encoding:"utf8"});
      if(result.error) throw result.error;
      const msg=JSON.stringify({program,optimize,target,actual:result.status,stdout:result.stdout});
      assert.equal(result.status,status,msg);
      assert.equal(result.stdout,output.replace(/\n/g,"\r\n"),msg);
      for(const [k,v] of Object.entries(writes)) assert.deepEqual(fs.readFileSync(path.join(cwd,k)),bytes(v),msg);
      runs++;
    } finally {
      for(const entry of fs.readdirSync(cwd)) fs.unlinkSync(path.join(cwd,entry));
      fs.rmdirSync(cwd);
    }
  }
}
const main=s=>"fn main(){"+s+"}";
test(source("mean"),"14.5\n",{"measures.txt":"12.5 14.75 16.25\n"},{"mean.txt":"14.5\n"});
test(source("mean"),"-2.5\n",{"measures.txt":"\t-1.0e1\r\n +5.0 "},{"mean.txt":"-2.5\n"});
test(source("mean"),"",{"measures.txt":" "},{},1);
test(source("mean"),"",{},{},77);
test(source("mean"),"",{"measures.txt":"3.1.2"},{},78);
test(source("mean"),"",{"measures.txt":[51,0,50]},{},78);
test(source("heap"),"0.25\n2.25\n6.25\n12.25\n0\n");
test(source("copy"),"5\n",{"input.bin":[0,128,255,1,0]},{"copy.bin":[0,128,255,1,0]});
test(source("copy"),"0\n",{"input.bin":""},{"copy.bin":""});
test(main('let b=bytes(3); b[0]=255; b[1]=65; b[2]=256; resize(b,5); print(b[1]); write_file("x", b); free(b);'),"65\n",{},{"x":[255,65,0,0,0]});
test(main('write_file("été.txt","début\\n"); append_file("été.txt",-9223372036854775808); let v=read_file("été.txt"); print(v[0]);'),"100\n",{"été.txt":"old"},{"été.txt":"début\n-9223372036854775808"});
test(main('let b=alloc(0); resize(b,4); b[1]=-5; b[3]=11; resize(b,2); resize(b,6); print(b[1]); print(b[3]);'),"-5\n0\n");
test(main('let a=alloc(4000); for i in 0..len(a) { a[i]=i*i; } print(a[3999]);'),"15992001\n");
test(main('for i in 0..40 { let a=alloc(i); if i<2 {continue;} if i==30 {break;} a[1]=i; } print(1);'),"1\n");
test('fn first(n){let a=alloc(2);a[1]=n;return a[1];} fn main(){print(first(30));}',"30\n");
test(main("let a=alloc(-1);"),"",{},{},74);
test(main("let a=alloc(1048577);"),"",{},{},74);
test(main("let a=alloc(0);a[0]=2;"),"",{},{},73);
test(main("let a=alloc(3);free(a);free(a);"),"",{},{},76);
test(main("let a=bytes(2);free(a);print(len(a));"),"",{},{},76);
test(main("let a=alloc(3);free(a);a[0]=1;"),"",{},{},76);
test(main("let a=alloc_f64(2);resize(a,1);print(a[1]);"),"",{},{},73);
test(main('let n:f64=2;print(1.0/n);print(n*3.25+1);print(5.5-n);print(i64(-2.9));print(f64(-5)/2);'),"0.5\n7.5\n3.5\n-2\n-2.5\n");
test(main("print(1.0/3); print(1e-8);print(2.5e20);"),"0.333333333333333\n1e-08\n2.5e+20\n");
test(main("let v=-1.5;print(v<0);print(v>=0);print(v==-1.5);print(!0.0);print(v&&0.0);if v {print(7);}"),"1\n0\n1\n1\n0\n7\n");
test("fn f(a:f64,b,c:f64,d):f64{return a*b+c/d;} fn main(){print(f(2.5,4,1,2));}","10.5\n");
test(main("print(1.0/-0.0);"),"",{},{},70);
test(main("print(1e308*100.0);"),"",{},{},75);
test(main("print(i64(1e30));"),"",{},{},75);
test(main("print(i64(-9223372036854775808.0));"),"-9223372036854775808\n");
test("fn f(n):f64{for i in 0..n {let a=alloc_f64(n); if i>0 {a[i]=2.5;return a[i];}}return -1;} fn main(){print(f(2));print(f(0));}","2.5\n-1\n");
test("fn f():f64{while 1 {return 0.0;}return 3.0;} fn main(){print(f());}","0\n");
test(main('let a=read_numbers("x"); resize(a,3); a[2]=a[0]*2.0; print(a[2]);'),"0.25\n",{"x":".125 3."});
test(main('append_file("out","a");append_file("out","b");let b=read_file("out");write_file("new",b);'),"",{},{out:"ab",new:"ab"});
test(main('let a=read_file("too-big");'),"",{"too-big":"x".repeat(1048577)},{},77);
test(main("let a=alloc(1048576);a[1048575]=9;print(a[1048575]);resize(a,0);print(len(a));"),"9\n0\n");
test(main("if 1 {let b=alloc(8);b[0]=42;print(b[0]);}let b=bytes(1);print(b[0]);"),"42\n0\n");
for(const invalid of ["let n:i32=1.5;","let a=bytes(1.2);","let a=alloc(2);a[0]=1.5;",
  "let a=[1,2];free(a);","return 2.5;","print(2.5%1);","free(x);",'write_file("",1);']) {
  assert.equal(noa.request({action:"check",program:main(invalid)}).ok,false,invalid);
}
const mean=source("mean"),cases=require("./examples/mean-cases.json");
assert.equal(noa.request({action:"verify",program:mean,cases}).pass,true);
assert.deepEqual(noa.request({action:"check",program:mean}).effects,
  {reads:["measures.txt"],writes:["mean.txt"],appends:["mean.txt"]});
assert.equal(noa.request(noa.describe().structured.example).files["out.txt"],"1.25");
assert.equal(noa.request({action:"emitExe",program:mean,target:"invalid"}).error.code,"TARGET");
const job=require("./examples/agent.json");
const built=noa.request(job);
assert.equal(built.pass,true);
assert.deepEqual(built.artifacts.map(a=>a.format),["PE32+","ELF64"]);
const failed=noa.request({...job,cases:[{...job.cases[0],expected:{files:{"mean.txt":"wrong"}}}]});
assert.equal(failed.pass,false);
assert.deepEqual(failed.results[0].mismatch,["files"]);
assert.deepEqual(failed.artifacts,[]);
const denied=noa.request({...job,allowFiles:{reads:["measures.txt"],writes:["mean.txt"]}});
assert.equal(denied.error.code,"FILE_DENIED");
assert.equal(denied.error.operation,"appends");
assert.equal(denied.error.path,"mean.txt");
assert.ok(!denied.artifacts);
assert.equal(noa.request({action:"check",program:'fn unused(){write_file("extra",1);}fn main(){}',allowFiles:{}}).error.code,"FILE_DENIED");
assert.equal(noa.request({action:"check",program:mean,allowFiles:{read:[]}}).error.code,"ALLOW_FILES");
assert.equal(check(mean,[]).error.code,"FILES");
assert.equal(check(mean,{"measures.txt":[256]}).error.code,"FILES");
const invalid=noa.request({action:"check",program:main("for i in 0..2 { if i { print(missing); } }")});
assert.equal(invalid.error.pointer,"/functions/main/body/0/4/0/2/0");
console.log(images+" v0.5 images checked, "+runs+" native runs on "+target+" · agent protocol OK");
