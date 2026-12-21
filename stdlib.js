"use strict";
// Ordinary NØA functions, compiled on first use. Calls are linked in a private
// namespace so that a user's fn fib or fn min keeps its original meaning.
const NOAStd=(()=>{
  // Fast doubling leaves a=F(n) and b=F(n+1). The same pair gives any
  // sequence with the recurrence F(n)=F(n-1)+F(n-2) and initial values x,y.
  const doubling="if n<0{^invalid()}a:=0;b:=1;p:=1;while p<=n/2{p*=2}while p{c:=a*(2*b-a);d:=a*a+b*b;if n/p%2{a=d;b=c+d}else{a=c;b=d}p/=2}";
  const definitions={
    abs:"(x){if x<0{^-x}^x}",
    sign:"(x){^(x>0)-(x<0)}",
    min:"(x,y){if x<y{^x}^y}",
    max:"(x,y){if x>y{^x}^y}",
    clamp:"(x,l,h){if l>h{^invalid()}if x<l{^l}if x>h{^h}^x}",
    ceildiv:"(x,y){^x/y+(x%y!=0&&(x<0)==(y<0))}",
    gcd:"(x,y){while y!=0{t:=x%y;x=y;y=t}if x<0{^-x}^x}",
    lcm:"(a,b){if !a||!b{^0}x:=a;y:=b;while y!=0{t:=x%y;x=y;y=t}r:=a/x*b;if r<0{^-r}^r}",
    pow:"(x,n){if n<0{^invalid()}r:=1;while n{if n%2{r*=x}n/=2;x*=x}^r}",
    isqrt:"(n){if n<0{^invalid()}if n<2{^n}l:=1;h:=3037000499;if n<h{h=n}while l<h{m:=l+(h-l+1)/2;if m<=n/m{l=m}else{h=m-1}}^l}",
    fact:"(n){if n<0{^invalid()}if n>=66{^0}p:=1;for i:2..n+1{p*=i}^p}",
    fib:"(n){"+doubling+"^a}",
    fibseed:"(n,x,y){"+doubling+"^(b-a)*x+a*y}",
    comb:"(n,k){if n<0||k<0||n>66{^invalid()}if k>n{^0}if k>n-k{k=n-k}r:=1;for i:1..k+1{m:=n-k+i;r=r/i*m+(r%i)*m/i}^r}",
    bitlen:"(n){if n<0{^invalid()}r:=0;while n{n/=2;r+=1}^r}",
    popcount:"(n){if n<0{^invalid()}r:=0;while n{r+=n%2;n/=2}^r}",
    reverse:"(n,b){if n<0||b<2{^invalid()}r:=0;while n{r=r*b+n%b;n/=b}^r}"
  };
  const names=Object.keys(definitions);
  const resolve=(name,parse)=>parse("@fn intrinsic"+definitions[name]).functions.intrinsic;
  // A # body is lowered to ordinary public statements. Lexical bindings win
  // over the implicit calls, even inside a loop, and text literals stay data.
  const arities=Object.freeze({
    abs:1,sign:1,isqrt:1,fact:1,fib:1,bitlen:1,popcount:1,reverse:1,
    gcd:2,lcm:2,comb:2,pow:2,ceildiv:2,min:2,max:2,clamp:3
  });
  const params=["a","b","c"];
  function expand(rows) {
    function expr(x,scope) {
      if(typeof x==="string") {
        if(scope.has(x)) return x;
        if(x==="D") return ["call","digits","a"];
        return Object.hasOwn(arities,x)?["call",x,...params.slice(0,arities[x])]:x;
      }
      if(!Array.isArray(x)) return x;
      const [op,name,...args]=x;
      if(["int","float","string"].includes(op)) return x;
      if(op==="call") {
        if(["sum","prod","min","max","count"].includes(name)) {
          if(args[0]==="D" && !scope.has("D") && args.length===2)
            return ["call",name,"d",expr("D",scope),expr(args[1],new Set([...scope,"d"]))];
          if(typeof args[0]==="string" && (args.length===4 ||
              (args.length===3 && (args[1]==="D" || args[1]?.[1]==="digits")))) {
            const local=new Set([...scope,args[0]]);
            return [op,name,args[0],...args.slice(1,-1).map(a=>expr(a,scope)),expr(args.at(-1),local)];
          }
        }
        return [op,name,...args.map(a=>expr(a,scope))];
      }
      if(op==="at") return [op,name,expr(args[0],scope)];
      return [op,...x.slice(1).map(a=>expr(a,scope))];
    }
    function block(body,outer) {
      const bound=new Set(outer),e=x=>expr(x,bound);
      return body.map(row=>{
        const [op,a,b,c,d]=row;
        if(op==="for") return [op,a,e(b),e(c),block(d,[...bound,a])];
        if(op==="if") return [op,e(a),block(b,bound),block(c,bound)];
        if(op==="while") return [op,e(a),block(b,bound)];
        if(["return","do","print"].includes(op)) return [op,e(a)];
        if(op==="put") return [op,a,e(b),e(c)];
        if(["set","resize","write_file","append_file"].includes(op)) return [op,a,e(b)];
        if(["let","array","alloc","alloc_f64","bytes","read_numbers","read_file"].includes(op)) {
          const value=op==="array"?b.map(e):op.startsWith("read_")?b:e(b);
          bound.add(a);
          return [op,a,value,...row.slice(3)];
        }
        return row;
      });
    }
    return block(rows,params);
  }
  // Prompt selection depends solely on the provided text. A short set of
  // conventional operators is cheaper to explain than a new opcode table.
  function brief(task,all=false,terse=false) {
    if(typeof task!=="string" || !task.trim() || task.length>65536)
      throw Object.assign(Error("Énoncé attendu (1 à 65 536 caractères)"),{code:"TASK"});
    const text=task.toLowerCase();
    const has=re=>all||re.test(text);
    const words=[];
    if(has(/abs|\bnegative|négatif|distance|difference|écart|déséquilibre|manhattan|magnitude/)) words.push("abs");
    if(has(/\bsign\b|\bsigne/)) words.push("sign");
    if(has(/clamp|borne/)) words.push("clamp");
    if(has(/ceil|round up|arrondi|plafond|capacity|capacité/)) words.push("ceildiv");
    if(has(/divisor|common multiple|greatest common|gcd|lcm|pgcd|ppcm|diviseur|multiple commun/)) words.push("gcd","lcm");
    if(has(/square root|perfect square|racine|carré parfait/)) words.push("isqrt");
    if(has(/factorial|factoriel/)) words.push("fact");
    if(has(/binom|combination|choose/)) words.push("comb");
    if(has(/fibo|lucas|suite|sequence|recurr/)) words.push("fib");
    if(has(/\bbits?\b|binary|binaire|base (2|two)|power of (2|two)|puissance de (2|deux)/)) words.push("bitlen","popcount");
    if(has(/reverse|invers|palindrom|backwards/)) words.push("reverse");
    let ref=terse?"C int expression only. Omit return. ** power, bools 0/1. min max":
      "NØA: final C int expression returns. ** power, bools 0/1. min max";
    if(words.length) ref+=" "+words.join(" ");
    ref+=".";
    if(words.length) ref+=terse?" Omit (a) on unary calls.":" Bare names use a,b,c by arity (min/max:2).";
    if(words.includes("fib")) ref+=" fib(n[,F0,F1]).";
    if(has(/decimal digit|chiffre|digit sum|sum of digits|\bdigits? of (?:nonnegative )?[a-z]\b/))
      ref+=terse?" D=digits(a). sum/prod/min/max/count(D), sum/count(D,expr in d).":
        " D=digits(a). sum/prod/min/max/count(D), count/sum(D,expr using digit d).";
    if(has(/through|inclusive|terms|termes|divisor|diviseur|\[1,|de 1 à|sum of (?:integers|squares|cubes)(?! of)|somme des (?:entiers|carrés|cubes)/))
      ref+=terse?" Prefer sum/prod/count(expr) over i=1..a inclusive.":
        " sum/prod/count(expr) for i=1..a inclusive.";
    if(has(/\bsteps? to|repeat|until|divisor|division|iterate|boucle|répét|itér|jusqu/))
      ref+=" x:=0;while x<a{x+=1};x";
    else if(words.includes("isqrt")) ref+=" x:=expr;result";
    return ref;
  }
  const guide=brief("full",true);
  return {names,resolve,guide,brief,expand,arities};
})();
if(typeof module!=="undefined") module.exports=NOAStd;
