"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {spawnSync}=require("node:child_process");
const noa=require("./noa");
const linux=process.platform==="linux",target=linux?"linux-x64":"windows-x64";
const native=(process.platform==="win32" || linux) && process.arch==="x64" && !process.argv.includes("--static");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"noa-tests-"));
const example=id=>fs.readFileSync(path.join(__dirname,"examples",id+".noa"),"utf8");
const vm=(program,args)=>noa.request({action:"run",program,args});
const emit=(program,optimize)=>noa.request({action:"emitExe",program,optimize,target});
let binaries=0,cases=0;
function test(program,tests) {
  const parsed=noa.request({action:"parse",program});
  assert.equal(parsed.ok,true,JSON.stringify(parsed.error));
  const results=tests.map(([args,stdout,exit=0])=>{
    const ref=vm(program,args);
    if (!ref.ok) assert.equal(ref.error.exitCode,exit,JSON.stringify(ref.error));
    else {
      assert.equal(ref.exitCode,exit);
      if (stdout!==undefined) assert.equal(ref.stdout,stdout.replace(/\n/g,"\r\n"));
    }
    return {args,stdout:ref.stdout??"",exit};
  });
  for (const opt of [false,true]) {
    const report=emit(program,opt);
    assert.equal(report.ok,true,JSON.stringify(report.error));
    assert.deepEqual(report,emit(JSON.parse(JSON.stringify(parsed.program)),opt));
    const bytes=Buffer.from(report.exeBase64,"base64");
    assert.equal(bytes.length,report.fileBytes);
    if(linux) assert.equal(bytes.readUInt16LE(18),62);
    else {
      assert.equal(bytes.readUInt16LE(132),0x8664);
      assert.equal(bytes.readUInt16LE(150)&0x2000,0);
    }
    const file=path.join(dir,"program"+(++binaries)+".exe");
    if (!native) continue;
    fs.writeFileSync(file,bytes,{flag:"wx",mode:0o755});
    for(const result of results) {
      const r=spawnSync(file,result.args.map(String),{timeout:5000,encoding:"utf8",windowsHide:true});
      if(r.error) throw r.error;
      const msg=JSON.stringify({program,args:result.args,opt,status:r.status});
      assert.equal(r.status>>>0,result.exit,msg);
      assert.equal(r.stdout,result.stdout,msg);
      cases++;
    }
  }
}
try {
  test(example("energy"),[[[],"20\n"],[[8],"120\n"],[[-4],"0\n"],[["abc"],"20\n"],[["+"],"20\n"],[["+10"],"220\n"],[[4000]]]);
  test(example("gcd"),[[[],"6\n"],[[105,-45],"15\n"],[[0,0],"0\n"],[[101,97],"1\n"]]);
  test(example("fib"),[[[1],"1\n"],[[17],"1597\n"],[[-1],"Choose a number from 0 to 35.\n",1]]);
  test(example("fizzbuzz"),[[[],"1\n2\nFizz\n4\nBuzz\nFizz\n7\n8\nFizz\nBuzz\n11\nFizz\n13\n14\nFizzBuzz\n"]]);
  test(example("sort"),[[[],"-2\n0\n1\n4\n7\n"],[[7,7,-4,7,0],"-4\n0\n7\n7\n7\n"],[[9,8,7,6,5]]]);
  test("fn main(){return 42;}",[[[],"",42]]);
  test("fn main(){print(0); print(1-2); print(9223372036854775807+1); print(9223372036854775808/-1); print(-7%3); print(-7/3);}",
    [[[],"0\n-1\n-9223372036854775808\n-9223372036854775808\n-1\n-2\n"]]);
  test("fn main(){let x:i8=255; let y:i16=65537; let z:i32=2147483648; print(x);print(y);print(z);x=128;print(x);}",
    [[[],"-1\n1\n-2147483648\n-128\n"]]);
  test("fn combine(a,b,c,d){return 1000*a+100*b+10*c+d;} fn main(){print(combine(1,2,combine(0,0,0,3),4));}",
    [[[],"1234\n"]]);
  test("fn main(){let s=0; for i in 0..5 { let j=0; while j<10 { j=j+1; if j==2 {continue;} if j==4 {break;} s=s+i*j; } } print(s);}",
    [[[],"40\n"]]);
  test("fn main(){print(0 && (1/0)); print(1 || 1/0);print(!0); print(-5&&1); print(12||0);}",[[[],"0\n1\n1\n1\n1\n"]]);
  test("fn main(){let a=[3,4]; a[arg(0,0)]=7;print(a[arg(1,0)]);}",[[[],"7\n"],[[-1],"",73],[[2],"",73],[[0,-2],"",73]]);
  test("fn main(){return 1/arg(0,0);}",[[[],"",70],[[2],"",0]]);
  test("fn loop(n){return loop(n+1);} fn main(){return loop(1);}",[[[],"",71]]);
  test('fn main(){print("NØA — résultat");print("ok");}',[[[],"NØA — résultat\nok\n"]]);
  test("fn main(){let a=1; if arg(0,0){let a=3; print(a);} print(a);}",[[[1],"3\n1\n"]]);
  test("fn main(){let z=arg(0,5);print(z*8);print(z+2147483647); print(z-2147483648); print(z%2==0); print(z%2!=0);}",
    [[[-3],"-24\n2147483644\n-2147483651\n0\n1\n"],[["9223372036854775807"]]]);
  const comparisons=["<","<=",">",">=","==","!="].map(s=>"print(x"+s+"y);if x"+s+"y { print(1); } else { print(0); }").join("");
  test("fn main(){let x=arg(0,1); let y=arg(1,2);"+comparisons+"}",[[[0,0]],[[1,2]],[[2,-1]],[["-9223372036854775808","9223372036854775807"]]]);
  test("fn main(){let a=1;let b=2;let c=3;let d=4;let e=5;let f=6;let g=7;let h=8;let i=9;let j=10;print(a+b+c+d+e+f+g+h+i+j);}",[[[],"55\n"]]);
  const opt="fn unused(){return 5;} fn main(){let a=3+4;if 0 {print(7);} print(a*8+0);}";
  test(opt,[[[],"56\n"]]);
  const optimized=emit(opt,true);
  assert.equal(emit(example("energy"),true).stats.inlined,1);
  assert.equal(emit(example("energy"),false).stats.inlined,0);
  test("fn discard(n){return 9;} fn main(){return discard(1/0);}",[[[],"",70]]);
  test('fn ping(){print("ping");return 2;} fn twice(x){return x+x;} fn main(){print(twice(ping()));}',[[[],"ping\n4\n"]]);
  for(const field of ["folded","deadBlocks","shifts","identities","unusedFunctions","shortJumps","registers"])
    assert.ok(optimized.stats[field]>0,field);
  assert.ok(optimized.codeBytes<emit(opt,false).codeBytes);
  for (const invalid of ["fn main(){break;}","fn main(){return x;}","fn main(){let x=1; let x=2;}",
    "fn main(x){}","fn f(){}","fn main(){return nope(1);}","fn main(){print(2)}",
    "fn main(){let x:f32=1;}","fn main(){let a=1; print(a[0]);}","fn main(){arg(65);}","fn main(){arg(1+2);}"])
    for(const opt of [true,false]) assert.equal(emit(invalid,opt).ok,false,invalid);
  console.log(binaries+" executable images verified, "+cases+" native "+target+" runs, optimizer and diagnostics OK");
} finally {
  for(const name of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir,name));
  fs.rmdirSync(dir);
}
