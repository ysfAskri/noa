"use strict";
// Ordinary NØA functions, compiled on first use. Calls are linked in a private
// namespace so that a user's fn fib or fn min keeps its original meaning.
const NOAStd=(()=>{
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
    // Fast doubling on successive bits. All operations follow i64 wrapping.
    fib:"(n){if n<0{^invalid()}a:=0;b:=1;p:=1;while p<=n/2{p*=2}while p{c:=a*(2*b-a);d:=a*a+b*b;if n/p%2{a=d;b=c+d}else{a=c;b=d}p/=2}^a}",
    comb:"(n,k){if n<0||k<0||n>66{^invalid()}if k>n{^0}if k>n-k{k=n-k}r:=1;for i:1..k+1{m:=n-k+i;r=r/i*m+(r%i)*m/i}^r}",
    bitlen:"(n){if n<0{^invalid()}r:=0;while n{n/=2;r+=1}^r}",
    popcount:"(n){if n<0{^invalid()}r:=0;while n{r+=n%2;n/=2}^r}",
    reverse:"(n,b){if n<0||b<2{^invalid()}r:=0;while n{r=r*b+n%b;n/=b}^r}"
  };
  const names=Object.keys(definitions);
  const resolve=(name,parse)=>parse("@fn intrinsic"+definitions[name]).functions.intrinsic;
  // This is the entire language-specific instruction used by the agent.
  const guide="NØA 0.7: bare final C expression returns (integer /, ** power, ?:, comparisons yield 0/1). x:=0;while x<a{x+=1};x. Builtins: "+names.join(" ")+". sum/prod/min/max/count(i,lo,hi,expr) excludes hi; also (d,digits(a),expr) or (digits(a)).";
  // Retrieval only selects parts of the public reference. It never uses an
  // oracle, candidate programs, test fixtures or a problem number.
  function brief(task) {
    if(typeof task!=="string" || !task.trim() || task.length>65536)
      throw Object.assign(Error("Énoncé attendu (1 à 65 536 caractères)"),{code:"TASK"});
    const text=task.toLowerCase();
    const hints=[
      [/sign|signe|positiv|negativ/,"sign"],
      [/clamp|bound|interval|range|borne/,"clamp"],
      [/ceil|round up|arrondi|plafond|capacity|capacité/,"ceildiv"],
      [/divis|multiple|common|commun|gcd|lcm|pgcd|ppcm/,"gcd lcm"],
      [/square|root|carré|racine/,"isqrt"],
      [/factorial|factoriel|binom|combination|choose/,"fact comb"],
      [/fibo|lucas|suite|sequence|recurr/,"fib"],
      [/bits?|binary|binaire|base (2|two)|power of (2|two)|puissance de (2|deux)/,"bitlen popcount"],
      [/reverse|invers|palindrom|backwards/,"reverse"]
    ];
    const math=["abs","min","max",...hints.filter(([r])=>r.test(text)).map(([,s])=>s)];
    let ref="NØA: last C integer expression returns (/ truncates, ** power, ?:). x:=0;while x<a{x+=1};x. Builtins "+math.join(" ")+".";
    const digits=/digit|chiffre|decimal|décimal/.test(text);
    if(digits || /sum|somme|product|produit|count|compte|range|interval|terms|termes/.test(text)) {
      ref+=" sum/prod/count/min/max(i,lo,hi,expr) excludes hi.";
      if(digits) ref+=" Also (digits(a)) or (d,digits(a),expr).";
    }
    return ref;
  }
  return {names,resolve,guide,brief};
})();
if(typeof module!=="undefined") module.exports=NOAStd;
