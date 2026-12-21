"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {spawnSync}=require("node:child_process");
const noa=require("./noa"),api=noa.request;
const target=process.platform==="linux"?"linux-x64":"windows-x64";
const native=["linux","win32"].includes(process.platform) && process.arch==="x64" && !process.argv.includes("--static");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"noa08-"));
let comparisons=0,runs=0;
function check(program,args,expected,stdout="",error=0){
  const res=api({action:"run",program,args});
  if(error)assert.equal(res.error?.exitCode,error,JSON.stringify({program,res}));
  else {
    assert.equal(res.value,String(expected),JSON.stringify({program,res}));
    assert.equal(res.stdout,stdout);
  }
  const expanded=api({action:"compact",program}),packed=api({action:"pack",program:expanded.program});
  for(const r of [expanded,packed]){
    assert.ok(r.ok,JSON.stringify({program,r}));
    assert.deepEqual(api({action:"run",program:r.program,args}),res);
  }
  assert.equal(api({action:"pack",program:packed.program}).program,packed.program);
  for(const optimize of [false,true]){
    const image=p=>api({action:"emitExe",program:p,optimize,target});
    const result=image(program);
    assert.ok(result.ok,JSON.stringify({program,error:result.error}));
    assert.deepEqual(result,image(expanded.program));
    assert.deepEqual(result,image(packed.program));
    comparisons++;
    if(!native)continue;
    const file=path.join(dir,"case"+comparisons+".exe");
    try{
      fs.writeFileSync(file,Buffer.from(result.exeBase64,"base64"),{mode:0o700});
      const v=spawnSync(file,args.map(String),{timeout:4000,windowsHide:true,encoding:"utf8"});
      if(v.error)throw v.error;
      assert.equal(v.status,error||Number(BigInt.asUintN(target==="linux-x64"?8:32,BigInt(expected))),program);
      assert.equal(v.stdout,stdout,program);
      runs++;
    }finally{if(fs.existsSync(file))fs.unlinkSync(file);}
  }
}
try {
  assert.equal(noa.describe().version,"0.8");
  assert.match(api({action:"guide",task:"Somme des chiffres"}).guide,/digits/);
  assert.match(api({action:"guide",task:"Fibonacci"}).guide,/fib/);
  assert.equal(api({action:"pack",program:"@arg(0)+arg(1)"}).program,"#a+b");
  assert.equal(api({action:"pack",program:"@gcd(arg(0),arg(1))"}).program,"#gcd");
  assert.equal(api({action:"pack",program:"@sum(digits(arg(0)))"}).program,"#sum(D)");
  assert.equal(api({action:"pack",program:"@arg(0,7)"}).program,"@arg(0,7)");
  assert.equal(api({action:"run",program:"@fn f(){7}f();"}).value,"0");
  assert.equal(api({action:"run",program:"@fn f(a,b,c){#sum(i*i)}f(3,0,0)"}).value,"14");
  check("#a+b*c",[7,4,8],39);
  check("#a+b+c",[4],4);
  check("#abs",[-6],6);
  check("#min+max",[3,5,100],8);
  check("#clamp",[99,2,7],7);
  check("#gcd+lcm",[15,6],33);
  check("#ceildiv",[15,4],4);
  check("#fib",[13],233);
  check("#fib(a,2,1)",[0],2);
  check("#fib(a,2,1)",[31],3010349);
  check("#fib(a,b,c)",[4,3,7],27);
  check("#fib(a,2,1)",[-1],0,"",81);
  check("#sum(i*i)",[5],55);
  check("#sum(b,i*i)",[99,4],30);
  check("#prod(i)+count(i%2==0)",[5],122);
  check("#sum(i)+prod(i)+count(i)",[0],1);
  check("#sum(i)+prod(i)+count(i)",[-7],1);
  check("#i:=17;sum(i,i)+i",[],170);
  check("#sum(i*sum(i,i))",[3],25);
  check("#sum(i,1,6,i*i)",[],55);
  check("#sum(D,d*d)",[123],14);
  check("#count(D,d==0)",[102030],3);
  check("#count(D)+prod(D)",[0],1);
  check("#min(D)+max(D)",[3021],3);
  check("#len(D)+sum(D)",[325],13);
  check("#sum(D)",[-1],0,"",81);
  check("#D:=4;sum(digits(a))+D",[123],10);
  check("#fib:=7;fib+fib(a)",[6],15);
  check("#abs:=7;for fib:0..a{abs+=fib};abs",[4],13);
  check("#sum(fib,1,4,fib)",[],6);
  check("#x:=0;while x<a{x+=1};x;",[9],9);
  check("#a?sum(i):99",[0],99);
  check("#print("+JSON.stringify("D")+");print(fib);a",[6],6,"D\r\n8\r\n");
  check("#v:=[a,b,c];v[0]=gcd;v[0]+v[2]",[12,18,3],9);
  for(const program of ["#","#sum(D,z)","#unknown","#sum(i,0,4,x)","#fib(1,2)","#sum(D,d);d","#a;;","#sum(3,1.2)"]){
    assert.equal(api({action:"check",program}).ok,false,program);
  }
  assert.equal(api({action:"check",program:'#write_file("x",a);a',allowFiles:{}}).error.code,"FILE_DENIED");
  const repair=api({action:"repair",program:"#sum(i*i",cases:[{args:[4],expected:{value:"30"}}]});
  assert.equal(repair.pass,true,JSON.stringify(repair));
  assert.equal(repair.program,"#sum(i*i)");
  assert.match(api({action:"guide",task:"Fibonacci",terse:true}).guide,/Omit return/);
  console.log(comparisons+" O0/O2 comparisons and "+runs+" native runs on "+target+" OK");
} finally{fs.rmdirSync(dir);}
