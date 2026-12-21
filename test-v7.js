"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {spawnSync}=require("node:child_process");
const noa=require("./noa"),api=noa.request;
const target=process.platform==="linux"?"linux-x64":"windows-x64";
const native=["linux","win32"].includes(process.platform) && process.arch==="x64" && !process.argv.includes("--static");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"noa07-"));
let comparisons=0,runs=0;
function check(program,value,stdout="",error=0){
  const r=api({action:"run",program});
  if(error) assert.equal(r.error?.exitCode,error,JSON.stringify({program,r}));
  else {
    assert.equal(r.value,String(value),JSON.stringify({program,r}));
    assert.equal(r.stdout,stdout);
  }
  const compact=api({action:"compact",program});
  assert.ok(compact.ok,JSON.stringify({program,compact}));
  assert.deepEqual(api({action:"run",program:compact.program}),r);
  for(const optimize of [false,true]) {
    const build=p=>api({action:"emitExe",program:p,optimize,target});
    const result=build(program);
    assert.ok(result.ok,JSON.stringify({program,error:result.error}));
    assert.deepEqual(result,build(compact.program));
    comparisons++;
    if(!native)continue;
    const file=path.join(dir,"case"+comparisons+".exe");
    try{
      fs.writeFileSync(file,Buffer.from(result.exeBase64,"base64"),{mode:0o700});
      const v=spawnSync(file,[],{timeout:4000,windowsHide:true,encoding:"utf8"});
      if(v.error)throw v.error;
      assert.equal(v.status,error||Number(BigInt.asUintN(target==="linux-x64"?8:32,BigInt(value))),program);
      assert.equal(v.stdout,stdout,program);
      runs++;
    }finally{if(fs.existsSync(file))fs.unlinkSync(file);}
  }
}
try {
  assert.equal(noa.describe().version,"0.8");
  assert.equal(api({action:"guide"}).guide,noa.describe().structured.guide);
  const ref=api({action:"guide",task:"Somme des chiffres"}).guide;
  assert.match(ref,/digits/);assert.doesNotMatch(ref,/fib/);
  assert.match(api({action:"guide",task:"Fibonacci sequence"}).guide,/fib/);
  assert.equal(api({action:"guide",task:" "}).error.code,"TASK");
  assert.equal(api({action:"compact",program:"fn main(){return 1+2;}"}).program,"@1+2");
  for(const s of ["@2**3**2","@(2**3)**2","@(-2)**4","@(1+2)**2","@arg(0)**2"])
    assert.equal(api({action:"compact",program:s}).program,s);
  noa.describe().structured.math.length=0;
  assert.ok(noa.describe().structured.math.includes("fib"));
  check("@x:=-5;if x<0{x=-x};x",5);
  check("@x:=5;while x>0{x-=1};x+9",9);
  check("@s:=0;for i:0..5{s+=i};s",10);
  check("fn main(){if 1{return 7;}else{return 9;};};",7);
  check("@fn f(x){x*x};f(7)",49);
  check("@fn f(){^5}f();",0);
  check("@v:=[5,7,9];v[2]=8;v[1]+v[2]",15);
  check("@0?1/0:1?12:2",12);
  check("@print(1?2:1.75)",0,"2\r\n");
  check("@fn noisy(){print(99);5}0?noisy():4",4);
  check("@2**3**2",512);
  check("@(-2)**4+-2**2",12);
  check("@a:=3;b:=2;((a<<b)|1)&15",13);
  check("@x:=-32;print(x>>2);1<<64",1,"-8\r\n");
  check("@abs(-7)+sign(-2)+ceildiv(3,2)",8);
  check("@ceildiv(-7,2)+ceildiv(7,-2)+ceildiv(-7,-2)+5",3);
  check("@min(2,7,1)+max(2,7,1)+clamp(20,0,9)",17);
  check("@fact(5)+comb(8,3)+fib(11)",265);
  check("@fn fib(x){x*2}fib(4)",8);
  check("@fn invalid(){0}isqrt(-1)",0,"",81);
  check("@fn pow(a,b){17}pow(2,3)+2**3",25);
  check("@gcd(-6,9)+lcm(6,9)+lcm(0,0)",21);
  check("@print(isqrt(9223372036854775807));print(comb(66,33));print(fib(92))",0,
    "3037000499\r\n7219428434016265740\r\n7540113804746346429\r\n");
  check("@reverse(1200)+reverse(6,2)+popcount(31)+bitlen(31)",34);
  check("@sum(i,1,6,i*i)+prod(j,1,4,j)+count(k,1,12,k%3==0)",64);
  check("@min(i,2,7,20-i)+max(j,1,7,j*j)",50);
  check("@i:=7;sum(i,0,i,i)+i",28);
  check("@sum(i,0,4,sum(j,0,i+1,i+j))",30);
  check("@sum(i,0,0,i)+prod(i,5,4,i)",1);
  check("@sum(digits(302))+prod(digits(29))+min(digits(437))+max(digits(914))",35);
  check("@len(digits(0))+count(digits(101))+count(d,digits(101),d==0)+sum(d,digits(15,2),d)",9);
  check("@sum(d,digits(123),d*d)",14);
  check("@fn f(x){print(x);x}sum(i,f(0),f(3),f(i))",3,"0\r\n3\r\n0\r\n1\r\n2\r\n");
  check("@fn f(x){print(x);x}max(f(1),f(2),f(3))",3,"1\r\n2\r\n3\r\n");
  for(const bad of ["min(i,0,0,i)","max(i,1,0,i)","sum(digits(12,1))","popcount(-1)","fact(-1)","comb(67,1)","2**-1","fib(-1)"])
    check("@"+bad,0,"",81);
  for(const body of ["x:=3;;x","if 1{};;1","x:=1 x+1","sum(i,0,2,j)","2.0&3","max(1)","digits(32)","sum(i,0,2,1.2)","a:=2;a?1","1.5**2"])
    assert.equal(api({action:"check",program:"@"+body}).ok,false,body);
  assert.equal(api({action:"check",program:'@fn f(){write_file("hidden",1);1}sum(i,0,4,f())',allowFiles:{}}).error.code,"FILE_DENIED");
  console.log(comparisons+" O0/O2 image comparisons and "+runs+" native runs on "+target+" OK");
} finally{fs.rmdirSync(dir);}
