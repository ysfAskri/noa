"use strict";
// Print the public tree, before optimization. The @ prefix is parsed by the
// normal frontend so there is only one type checker and execution model.
const NOACompact=(()=>{
  const lang=typeof module!=="undefined"?require("./program"):NOAProgram;
  const {arities}=typeof module!=="undefined"?require("./stdlib"):NOAStd;
  const ops={or:["||",1],and:["&&",2],bor:["|",2.25],band:["&",2.5],shl:["<<",4.5],shr:[">>",4.5],eq:["==",3],ne:["!=",3],lt:["<",4],le:["<=",4],
    gt:[">",4],ge:[">=",4],add:["+",5],sub:["-",5],mul:["*",6],div:["/",6],mod:["%",6]};
  function expr(x,prec=0) {
    if(!Array.isArray(x)) return String(x);
    const [op,a,b]=x;
    if(op==="choose") {
      const s=expr(a,1)+"?"+expr(b)+":"+expr(x[3]);
      return prec?"("+s+")":s;
    }
    if(op==="power") {
      // Power associates to the right. Only group a base that needs it.
      const base=expr(a,7);
      const group=/^[-!]/.test(base) || (Array.isArray(a) && a[0]==="power");
      return (group?"("+base+")":base)+"**"+expr(b,7);
    }
    if(Object.hasOwn(ops,op)) {
      const [sign,rank]=ops[op];
      const s=expr(a,rank)+sign+expr(b,rank+0.125);
      return rank<prec?"("+s+")":s;
    }
    if(op==="int") return a;
    if(op==="float") {
      const s=Object.is(a,-0)?"-0":String(a);
      return /[.e]/i.test(s)?s:s+".0";
    }
    if(op==="neg" || op==="not") return (op==="neg"?"-":"!")+expr(a,7);
    if(op==="at") return a+"["+expr(b)+"]";
    if(op==="call") return a+"("+x.slice(2).map(y=>expr(y)).join(",")+")";
    return op+"("+x.slice(1).map(y=>expr(y)).join(",")+")";
  }
  function block(rows,tail=false) {
    return rows.map((row,i)=>{
      const [op,a,b,c,d]=row;
      if(tail && i===rows.length-1 && op==="return") return expr(a);
      if(op==="for") return "for "+a+":"+expr(b)+".."+expr(c)+"{"+block(d)+"}";
      if(op==="while") return "while "+expr(a)+"{"+block(b)+"}";
      if(op==="if") return "if "+expr(a)+"{"+block(b)+"}"+(c?.length?"else{"+block(c)+"}":"");
      return statement(row)+(i===rows.length-1&&op!=="do"?"":";");
    }).join("");
  }
  function statement([op,a,b,c]) {
    const quote=JSON.stringify;
    switch(op) {
      case "let":return (c && c!=="auto"?"let "+a+":"+c+"=":a+":=")+expr(b);
      case "set":
        if(Array.isArray(b) && b[1]===a && ["add","sub","mul","div","mod"].includes(b[0]))
          return a+ops[b[0]][0]+"="+expr(b[2]);
        return a+"="+expr(b);
      case "array":return a+":=["+b.map(x=>expr(x)).join(",")+"]";
      case "put":return a+"["+expr(b)+"]="+expr(c);
      case "break":case "continue":return op;
      case "return":return "^"+expr(a);
      case "text":return "print("+quote(a)+")";
      case "print":return "print("+expr(a)+")";
      case "do":return "("+expr(a)+")";
      case "alloc":case "alloc_f64":case "bytes":return a+":="+op+"("+expr(b)+")";
      case "read_file":case "read_numbers":return a+":="+op+"("+quote(b)+")";
      case "write_file":case "append_file":
        return op+"("+quote(a)+","+(Array.isArray(b)&&b[0]==="string"?quote(b[1]):expr(b))+")";
      case "free":return "free("+a+")";
      case "resize":return "resize("+a+","+expr(b)+")";
      default:throw Error("Instruction non représentable");
    }
  }
  // Normalize signed literals because '-' is a unary operation in text.
  function shape(plan) {
    return JSON.stringify([...plan.table].sort(([a],[b])=>a<b?-1:a>b?1:0),(_,v)=>{
      if(typeof v==="bigint") return ["integer",String(v)];
      if(Array.isArray(v) && v[0]==="neg" && typeof v[1]==="bigint")
        return ["integer",String(BigInt.asIntN(64,-v[1]))];
      if(Array.isArray(v) && v[0]==="fneg" && v[1]?.[0]==="float")
        return ["float",-v[1][1]];
      return Object.is(v,-0)?"-0.0":v;
    });
  }
  function compact(source) {
    const p=typeof source==="string"?lang.parse(source):source;
    const before=lang.prepare(p,false);
    let program="@";
    for(const [name,fn] of Object.entries(p.functions)) {
      if(name==="main") continue;
      const params=fn.params.map(v=>Array.isArray(v)?v.join(":"):v).join(",");
      program+="fn "+name+"("+params+")"+(fn.returns==="f64"?":f64":"")+"{"+block(fn.body,true)+"}";
    }
    program+=block(p.functions.main.body,true);
    if(shape(before)!==shape(lang.prepare(program,false)))
      throw Object.assign(Error("La forme courte changerait le programme"),{code:"COMPACT"});
    const bytes=s=>new TextEncoder().encode(s).length;
    return {program,bytes:bytes(program),inputBytes:bytes(typeof source==="string"?source:JSON.stringify(source))};
  }
  // The host can supply a tokenizer. JSON callers use UTF-8 bytes and never
  // execute a model-provided scoring function.
  function pack(source,score) {
    const bytes=s=>new TextEncoder().encode(s).length;
    const cost=score||bytes;
    const p=typeof source==="string"?lang.parse(source):source;
    const original=lang.prepare(p,false), normal=compact(p);
    const options=new Set([normal.program]);
    if(typeof source==="string") options.add(source);
    let target=original,body=p.functions.f?.body;
    // Lift a single argument-only expression to the same three-argument frame
    // as a # body. Reject captures and non-default fallback values.
    const rows=p.functions.main.body;
    if(Object.keys(p.functions).length===1 &&
       rows.length===1 && rows[0][0]==="return") {
      let ok=true;
      function lift(x) {
        if(!Array.isArray(x)) { if(typeof x==="string")ok=false; return x; }
        const [op,name,...args]=x;
        if(op==="arg") {
          const index=Array.isArray(name)&&name[0]==="int"?Number(name[1]):name;
          if(Number.isInteger(index) && index>=0 && index<3 && !args.length) return "abc"[index];
          ok=false;
        }
        if(["int","float"].includes(op))return x;
        if(op==="call")return [op,name,...args.map(lift)];
        return [op,...x.slice(1).map(lift)];
      }
      const value=lift(rows[0][1]);
      if(ok) {
        const wrapper=lang.parse("#0");
        body=wrapper.functions.f.body=[["return",value]];
        target=lang.prepare(wrapper,false);
      }
    }
    if(body) {
      const expected=shape(target);
      function shrink(x) {
        if(!Array.isArray(x))return x;
        const [op,name,...args]=x;
        if(op==="call") {
          if(name==="digits" && args.length===1 && args[0]==="a")return "D";
          if(Object.hasOwn(arities,name) && args.length===arities[name] &&
              args.every((v,i)=>v==="abc"[i]))return name;
          if(["sum","prod","min","max","count"].includes(name) &&
             args.length===3 && args[0]==="d" && shrink(args[1])==="D")
            return ["call",name,"D",shrink(args[2])];
        }
        return x.map(shrink);
      }
      for(const rows of [body,shrink(body)]) {
        const candidate="#"+block(rows,true);
        try {
          if(shape(lang.prepare(candidate,false))===expected)options.add(candidate);
        } catch { /* A colliding binding or unsupported wrapper keeps @. */ }
      }
    }
    const candidates=[...options].map(program=>({program,cost:cost(program),bytes:bytes(program)}));
    candidates.sort((a,b)=>a.cost-b.cost || a.bytes-b.bytes);
    const input=typeof source==="string"?source:JSON.stringify(source);
    return {...candidates[0],inputCost:cost(input),inputBytes:bytes(input),unit:score?"tokens":"bytes"};
  }
  return {compact,pack};
})();
if(typeof module!=="undefined") module.exports=NOACompact;
