"use strict";
// Surface syntax and structured JSON share one checked, lexical IR.
const NOAProgram = (() => {
  const std=typeof module!=="undefined"?require("./stdlib"):NOAStd;
  function fail(code,message,where={}) { throw Object.assign(Error(message),{code,...where}); }
  const ops = {
    "||":["or",1],"&&":["and",2],"==":["eq",3],"!=":["ne",3],
    "|":["bor",2.25],"&":["band",2.5],"<<":["shl",4.5],">>":["shr",4.5],
    "<":["lt",4],"<=":["le",4],">":["gt",4],">=":["ge",4],
    "+":["add",5],"-":["sub",5],"*":["mul",6],"/":["div",6],"%":["mod",6]
  };
  const binary = new Set(Object.values(ops).map(a=>a[0]));
  const builtins = ["arg","len","f64","i64","alloc","alloc_f64","bytes","free","resize",
    "read_file","read_numbers","write_file","append_file"];
  const valid = s => typeof s==="string" && /^[A-Za-z_][A-Za-z_0-9]{0,62}$/.test(s);
  function parse(source) {
    if (typeof source!=="string" || source.length>262144) fail("SOURCE","Source attendue, 256 K caractères maximum");
    const re = /\s+|\/\/[^\n]*|"(?:[^"\\\n]|\\.)*"|(?:\d+\.\d+|\d+)(?:[eE][+-]?\d+)?|[A-Za-z_]\w*|\.\.|\*\*|<<|>>|==|!=|<=|>=|&&|\|\||./gy;
    const tokens = [];
    for (const m of source.matchAll(re)) {
      if (!/^(?:\s|\/\/)/.test(m[0])) tokens.push({value:m[0],at:m.index});
    }
    let pos=0;
    const peek = () => tokens[pos]?.value;
    function syntax(message,expected) {
      const offset=tokens[pos]?.at ?? source.length;
      const prefix=source.slice(0,offset);
      const line=prefix.split("\n").length,column=prefix.length-prefix.lastIndexOf("\n");
      fail("SYNTAX",message+" ("+line+","+column+")",{line,column,offset,expected});
    }
    function take(s) { if (peek()===s) { pos++; return true; } return false; }
    function expect(s) { if (!take(s)) syntax("Attendu : "+s,s); }
    const kernel=take("#"),compact=kernel || take("@");
    function name() {
      if (!valid(peek())) syntax("Identifiant attendu");
      return tokens[pos++].value;
    }
    function args(item) {
      const a=[]; expect("(");
      if (!take(")")) {
        do { a.push(item()); } while (take(","));
        expect(")");
      }
      return a;
    }
    function string() {
      if (!peek()?.startsWith('"')) syntax("Chaîne attendue");
      try {const value=JSON.parse(peek()); pos++; return value;}
      catch {syntax("Chaîne invalide");}
    }
    function expr(min=0) {
      let x;
      if (take("(")) { x=expr(); expect(")"); }
      else if (take("-")) x=["neg",expr(7)];
      else if (take("!")) x=["not",expr(7)];
      else if (/^\d+$/.test(peek())) x=["int",tokens[pos++].value];
      else if (/^\d/.test(peek())) x=["float",Number(tokens[pos++].value)];
      else {
        const id=name();
        if (take("[")) { x=["at",id,expr()]; expect("]"); }
        else if (peek()!=="(") x=id;
        else {
          const values=args(expr);
          x=["arg","len","f64","i64"].includes(id) ? [id,...values] : ["call",id,...values];
        }
      }
      if(min<=7 && take("**")) x=["power",x,expr(7)];
      while (Object.hasOwn(ops,peek()) && ops[peek()][1]>=min) {
        const [op,rank]=ops[tokens[pos++].value];
        x=[op,x,expr(rank+0.125)];
      }
      if(min===0 && take("?")) {
        const yes=expr();expect(":");x=["choose",x,yes,expr()];
      }
      return x;
    }
    function block(implicit=false,tail=false,dense=false) {
      const rows=[]; if(!implicit) expect("{");
      if(compact && tail && !implicit && take("#")) dense=true;
      while (implicit ? pos<tokens.length : !take("}")) {
        if(peek()===undefined) syntax("Bloc non fermé","}");
        if (take("if")) {
          const cond=expr(),yes=block();
          rows.push(["if",cond,yes,take("else")?block():[]]);
        } else if (take("while")) rows.push(["while",expr(),block()]);
        else if (take("for")) {
          const id=name(); if(!(compact && take(":"))) expect("in"); const start=expr(); expect("..");
          rows.push(["for",id,start,expr(),block()]);
        } else {
          const next=tokens[pos+1]?.value;
          const short=compact && valid(peek()) && next===":" && tokens[pos+2]?.value==="=";
          if (short || take("let")) {
            const id=name(), type=take(":") && !short ? name() : "auto";
            expect("=");
            if (["alloc","alloc_f64","bytes","read_file","read_numbers"].includes(peek())) {
              if (type!=="auto") syntax("Le constructeur détermine le type du tableau");
              const op=name();expect("(");
              rows.push([op,id,op.startsWith("read_")?string():expr()]);expect(")");
            } else if (take("[")) {
              if (type!=="i64" && type!=="auto") syntax("Tableau i64 attendu");
              const items=[expr()];
              while (take(",")) items.push(expr());
              expect("]");rows.push(["array",id,items]);
            } else rows.push(["let",id,expr(),type]);
          } else if (take("free")) {
            expect("(");rows.push(["free",name()]);expect(")");
          } else if (take("resize")) {
            expect("(");const id=name();expect(",");rows.push(["resize",id,expr()]);expect(")");
          } else if (peek()==="write_file" || peek()==="append_file") {
            const op=name();expect("(");const path=string();expect(",");
            const data=peek()?.startsWith('"')?["string",string()]:expr();
            rows.push([op,path,data]);expect(")");
          } else if (take("return") || (compact && take("^"))) rows.push(["return",expr()]);
          else if (peek()==="break" || peek()==="continue") rows.push([tokens[pos++].value]);
          else if (take("print")) {
            expect("(");
            if (peek()?.startsWith('"')) {
              rows.push(["text",string()]);
            } else rows.push(["print",expr()]);
            expect(")");
          } else if (compact && valid(peek()) && ["+","-","*","/","%"].includes(next) && tokens[pos+2]?.value==="=") {
            const id=name();pos+=2;rows.push(["set",id,[ops[next][0],id,expr()]]);
          } else if (tokens[pos+1]?.value==="=") {
            const id=name(); expect("="); rows.push(["set",id,expr()]);
          } else {
            const value=expr();
            if(Array.isArray(value) && value[0]==="at" && take("="))
              rows.push(["put",value[1],value[2],expr()]);
            else {
              const end=implicit?undefined:"}";
              const last=peek()===end || (dense && peek()===";" && tokens[pos+1]?.value===end);
              rows.push([compact && tail && last?"return":"do",value]);
            }
          }
          if(!(compact && (peek()==="}" || peek()===undefined))) expect(";");
          continue;
        }
        // A single trailing separator after a complete block is optional.
        take(";");
      }
      if(dense && !rows.length) syntax("Corps de fonction attendu");
      return dense?std.expand(rows):rows;
    }
    const functions=Object.create(null);
    if(kernel) {
      functions.f={params:["a","b","c"],returns:"i64",body:block(true,true,true)};
      functions.main={params:[],returns:"i64",body:[["return",["call","f",...[0,1,2].map(n=>["arg",["int",String(n)]])]]]};
      return {functions};
    }
    while (pos<tokens.length && (!compact || peek()==="fn")) {
      expect("fn"); const id=name();
      if (Object.hasOwn(functions,id)) syntax("Fonction répétée : "+id);
      const params=args(()=>{const p=name();return take(":")?[p,name()]:p;});
      const returns=take(":")?name():"i64";
      functions[id]={params,returns,body:block(false,true)};
      take(";");
    }
    if(compact) {
      if(Object.hasOwn(functions,"main")) syntax("Le bloc principal est implicite après @");
      functions.main={params:[],returns:"i64",body:block(true,true)};
    }
    return {functions};
  }

  const wrap = x => BigInt.asIntN(64,x);
  function calc(op,a,b) {
    switch (op) {
      case "add": return wrap(a+b);
      case "sub": return wrap(a-b);
      case "mul": return wrap(a*b);
      case "band":return a&b;
      case "bor":return a|b;
      case "shl":return wrap(a<<(b&63n));
      case "shr":return a>>(b&63n);
      case "div": case "mod":
        if (b===0n) fail("DIV_ZERO","Division par zéro",{exitCode:70});
        return op==="div"?wrap(a/b):a%b;
      case "neg": return wrap(-a);
      case "not": return BigInt(!a);
      case "eq": return BigInt(a===b);
      case "ne": return BigInt(a!==b);
      case "lt": return BigInt(a<b);
      case "le": return BigInt(a<=b);
      case "gt": return BigInt(a>b);
      case "ge": return BigInt(a>=b);
      case "and": return BigInt(!!(a&&b));
      case "or": return BigInt(!!(a||b));
      default: fail("OP","Opération inconnue");
    }
  }

  function prepare(source,optimize=true) {
    const {functions}=(typeof source==="string"?parse(source):source) ?? {};
    if (!functions || typeof functions!=="object" || Array.isArray(functions) || !Object.hasOwn(functions,"main"))
      fail("MAIN","Fonction main attendue");
    const entries=Object.entries(functions);
    if (entries.length>128) fail("LIMIT","128 fonctions maximum");
    const table=new Map(),stats={folded:0,identities:0,deadBlocks:0,inlined:0,unusedFunctions:0};
    function link(name) {
      const key="$"+name;
      if(!table.has(key)) {
        const f=std.resolve(name,parse);
        entries.push([key,f]);
        table.set(key,{name:key,arity:f.params.length,types:f.params.map(()=>"i64"),returns:"i64",locals:[],cells:0,body:[]});
      }
      return key;
    }
    for (const [id,f] of entries) {
      if (!valid(id) || builtins.includes(id) || !Array.isArray(f?.params) || f.params.length>4 ||
          (id==="main" && f.params.length) || !Array.isArray(f.body))
        fail("FUNCTION","Signature invalide",{function:id});
      const types=f.params.map(p=>Array.isArray(p)?p[1]:"i64"),returns=f.returns??"i64";
      if (![...types,returns].every(t=>t==="i64"||t==="f64") || (id==="main" && returns!=="i64"))
        fail("FUNCTION","Types i64 ou f64 requis, main retourne i64",{function:id});
      table.set(id,{name:id,arity:f.params.length,types,returns,locals:[],cells:0,body:[]});
    }
    let budget=24000;
    for (const [id,f] of entries) {
      const fn=table.get(id), scopes=[new Map()];
      let pointer="/functions/"+id+"/params";
      function bad(message,extra={}) { fail("COMPILE",id+" · "+message,{function:id,pointer,...extra}); }
      function declare(name,type="i64") {
        const scope=scopes.at(-1);
        if (!valid(name) || scope.has(name) || !["i8","i16","i32","i64","f64"].includes(type))
          bad("Variable ou type invalide : "+name);
        const slot=fn.locals.length;
        if (slot>=128) bad("128 variables maximum");
        scope.set(name,slot); fn.locals.push(type==="f64"?"f64":Number(type.slice(1)));
        return slot;
      }
      function lookup(name,array=false) {
        for(let i=scopes.length-1;i>=0;i--) if(scopes[i].has(name)) {
          const value=scopes[i].get(name);
          if (array!==(typeof value==="object")) bad("Type incompatible : "+name);
          return value;
        }
        bad("Variable inconnue : "+name,{unknown:name,available:[...new Set(scopes.flatMap(s=>
          [...s].filter(([,v])=>array===(typeof v==="object")).map(([k])=>k)))]});
      }
      for(const p of f.params) {
        if (Array.isArray(p) && p.length!==2) bad("Paramètre invalide");
        if (Array.isArray(p)) declare(p[0],p[1]); else declare(p);
      }
      function floating(x) {
        return Array.isArray(x) && (["float","f64","fneg","fop","chooseF"].includes(x[0]) ||
          (x[0]==="get" && fn.locals[x[1]]==="f64") || (x[0]==="at" && x[1].type==="f64") ||
          (x[0]==="call" && table.get(x[1]).returns==="f64"));
      }
      function integer(x) { if(floating(x)) bad("Entier attendu, utilisez i64(...)"); return x; }
      const real=x=>floating(x)?x:["f64",x];
      const convert=(x,type)=>type==="f64"?real(x):integer(x);
      const truth=x=>floating(x)?["fcmp","ne",x,["float",0]]:x;
      const digits=x=>Array.isArray(x) && x[0]==="call" && x[1]==="digits" && !Object.hasOwn(functions,"digits");
      // Lower a reduction to a scoped loop in the existing IR. The bounds,
      // digit source, base and each mapped value are evaluated exactly once.
      function fold(kind,args,sub) {
        const literal=args.length===1 && digits(args[0]);
        const source=literal?args[0]:args.length===3 && digits(args[1])?args[1]:null;
        const inclusive=!source && args.length<=2;
        const slot=()=>{
          if(fn.locals.length>=128) bad("Trop de variables dans la réduction");
          return fn.locals.push(64)-1;
        };
        const get=i=>["get",i],set=(i,v)=>["set",i,v];
        const acc=slot(),item=slot(),body=[set(acc,kind==="prod"?1n:0n)];
        const extrema=kind==="min"||kind==="max",seen=extrema?slot():null;
        if(extrema) body.push(set(seen,0n));
        let lo,hi,n,base;
        if(source) {
          if((!literal && args.length!==3) || ![3,4].includes(source.length)) bad("digits(n, base?) attendu");
          n=slot();base=slot();
          body.push(set(n,integer(sub(source[2]))),set(base,source.length===4?integer(sub(source[3])):10n),
            ["if",["or",["lt",get(n),0n],["lt",get(base),2n]],[["do",["domain"]]],[]]);
        } else if(inclusive) {
          lo=0n;hi=integer(sub(args.length===1?"a":args[0]));
        } else {
          lo=integer(sub(args[1]));hi=integer(sub(args[2]));
        }
        scopes.push(new Map());
        const i=literal?slot():declare(inclusive?"i":args[0]);
        const mapped=literal?(kind==="count"?1n:get(i)):integer(sub(args.at(-1)));
        scopes.pop();
        const step=[set(item,mapped)];
        if(extrema) {
          step.push(["if",["or",["not",get(seen)],[kind==="min"?"lt":"gt",get(item),get(acc)]],
            [set(acc,get(item)),set(seen,1n)],[]]);
        } else {
          step.push(set(acc,[kind==="prod"?"mul":"add",get(acc),kind==="count"?["ne",get(item),0n]:get(item)]));
        }
        if(source) {
          body.push(["while",1n,[set(i,["mod",get(n),get(base)]),...step,set(n,["div",get(n),get(base)]),
            ["if",["eq",get(n),0n],[["break"]],[]]]]);
        } else if(inclusive) {
          // Iterate 0..n-1 internally so n = INT64_MAX never overflows at n+1.
          const index=slot();
          body.push(["for",index,slot(),lo,hi,[set(i,["add",get(index),1n]),...step]]);
        } else body.push(["for",i,slot(),lo,hi,step]);
        if(extrema) body.push(["if",["not",get(seen)],[["do",["domain"]]],[]]);
        return ["fold",body,acc];
      }
      function intrinsic(name,args,sub) {
        if(["sum","prod","count"].includes(name) && (args.length===1 || args.length===2))
          return fold(name,args,sub);
        if(name==="fib" && args.length===3) name="fibseed";
        if(["sum","prod","min","max","count"].includes(name) &&
            ((args.length===1 && digits(args[0])) || (args.length===3 && digits(args[1])) ||
            (args.length===4 && typeof args[0]==="string" && (!["min","max"].includes(name) || !scopes.some(s=>s.has(args[0]))))))
          return fold(name,args,sub);
        if(!std.names.includes(name)) bad("Appel invalide : "+name);
        const key=link(name);
        if((name==="min" || name==="max") && args.length>=2 && args.length<=32)
          return args.map(v=>integer(sub(v))).reduce((a,b)=>["call",key,a,b]);
        if(name==="reverse" && args.length===1) args=[args[0],10];
        if(args.length!==table.get(key).arity) bad("Arity · "+name);
        return ["call",key,...args.map(v=>integer(sub(v)))];
      }
      function pathName(path) {
        if(typeof path!=="string" || !path || path.length>240 || path.includes("\0")) bad("Chemin de fichier invalide");
        return path;
      }
      function expression(x,depth=0) {
        if (--budget<0 || depth>80) bad("Expression trop complexe");
        if (typeof x==="string") return ["get",lookup(x)];
        if (Number.isSafeInteger(x)) return BigInt(x);
        if (!Array.isArray(x)) bad("Expression invalide");
        const [op,a,b]=x, sub=y=>expression(y,depth+1);
        if(op==="power" && x.length===3) return intrinsic("pow",[a,b],sub);
        if(op==="choose" && x.length===4) {
          const test=truth(sub(a)),yes=sub(b),no=sub(x[3]);
          return floating(yes)||floating(no)?["chooseF",test,real(yes),real(no)]:["choose",test,yes,no];
        }
        if (op==="int" && x.length===2 && typeof a==="string" && /^-?\d{1,20}$/.test(a)) return wrap(BigInt(a));
        if (op==="float" && x.length===2 && Number.isFinite(a)) return ["float",a];
        if (op==="f64" && x.length===2) return real(sub(a));
        if (op==="i64" && x.length===2) {const v=sub(a);return floating(v)?["i64",v]:v;}
        if (op==="at" && x.length===3) return ["at",lookup(a,true),integer(sub(b))];
        if (op==="len" && x.length===2) {
          if(digits(a)) return fold("count",[a],sub);
          const slot=lookup(a,true);return slot.heap?["len",slot]:BigInt(slot.length);
        }
        if (op==="call") {
          if(id.startsWith("$") && a==="invalid" && x.length===2) return ["domain"];
          if(!valid(a)) bad("Appel invalide : "+a);
          if(!table.has(a)) return intrinsic(a,x.slice(2),sub);
          if (!table.has(a) || x.length!==table.get(a).arity+2) bad("Appel invalide : "+a);
          return ["call",a,...x.slice(2).map((v,i)=>convert(sub(v),table.get(a).types[i]))];
        }
        if (op==="arg" && (x.length===2 || x.length===3)) {
          if (!Number.isSafeInteger(a) && !(Array.isArray(a) && a[0]==="int"))
            bad("Indice arg littéral attendu");
          const slot=sub(a);
          if (typeof slot!=="bigint" || slot<0n || slot>63n) bad("Indice arg attendu entre 0 et 63");
          return ["arg",Number(slot),integer(sub(x.length===3?b:0))];
        }
        const unary=op==="neg" || op==="not";
        if (unary ? x.length!==2 : !binary.has(op) || x.length!==3) bad("Expression invalide : "+op,{operator:op});
        const l=sub(a),r=unary?undefined:sub(b);
        if (floating(l) || floating(r)) {
          if (["mod","band","bor","shl","shr"].includes(op)) bad("Opération sur entiers requise");
          if (op==="neg") return ["fneg",l];
          if (op==="not") return ["not",truth(l)];
          if (op==="and" || op==="or") return [op,truth(l),truth(r)];
          return [["add","sub","mul","div"].includes(op)?"fop":"fcmp",op,real(l),real(r)];
        }
        if (optimize) {
          if (typeof l==="bigint" && (unary || typeof r==="bigint") &&
              !((op==="div" || op==="mod") && r===0n)) {
            stats.folded++; return calc(op,l,r);
          }
          if ((["add","sub"].includes(op) && r===0n) || (["mul","div"].includes(op) && r===1n)) {
            stats.identities++; return l;
          }
        }
        return unary?[op,l]:[op,l,r];
      }
      function block(rows,loop=0,depth=0,scope=true,path="/functions/"+id+"/body") {
        pointer=path;
        if (!Array.isArray(rows) || depth>48) bad("Bloc invalide ou trop profond");
        if (scope) scopes.push(new Map());
        const out=[];
        let stopped=false;
        for (const [index,row] of rows.entries()) {
          pointer=path+"/"+index;
          const nested=(body,field,loops=loop)=>block(body,loops,depth+1,true,path+"/"+index+"/"+field);
          if (--budget<0 || !Array.isArray(row)) bad("Instruction invalide ou limite dépassée");
          const [op,a,b,c,d]=row;
          const arity={let:[3,4],set:[3],array:[3],put:[4],if:[3,4],while:[3],for:[5],break:[1],continue:[1],
            alloc:[3],alloc_f64:[3],bytes:[3],read_file:[3],read_numbers:[3],free:[2],resize:[3],
            write_file:[3],append_file:[3],return:[2],print:[2],text:[2],do:[2]};
          if (!Object.hasOwn(arity,op) || typeof op!=="string" || !arity[op].includes(row.length))
            bad("Instruction inconnue ou nombre d’arguments incorrect",{instruction:op});
          const put = s => { if (!stopped) out.push(s); };
          if (["alloc","alloc_f64","bytes","read_file","read_numbers"].includes(op)) {
            if (!valid(a) || scopes.at(-1).has(a) || fn.cells+2>192) bad("Tableau dynamique invalide");
            const read=op.startsWith("read_");
            const value=read?pathName(b):integer(expression(b));
            const type=["bytes","read_file"].includes(op)?"u8":op==="alloc"?"i64":"f64";
            const slot={heap:true,type,base:fn.cells};
            scopes.at(-1).set(a,slot);fn.cells+=2;
            put(["new",slot,value,op]);
          } else if(op==="free" || op==="resize") {
            const slot=lookup(a,true);
            if (!slot.heap) bad("Tableau dynamique attendu");
            put(op==="free"?["free",slot]:["resize",slot,integer(expression(b))]);
          } else if(op==="write_file" || op==="append_file") {
            const path=pathName(a);
            let value,type;
            if(Array.isArray(b) && b[0]==="string" && typeof b[1]==="string" && b.length===2) {
              if (b[1].length>65536) bad("Texte trop long");
              type="text";value=b[1];
            } else {
              const binding=typeof b==="string"?[...scopes].reverse().find(s=>s.has(b))?.get(b):null;
              if (binding?.type==="u8") {type="u8";value=binding;}
              else {value=expression(b);type=floating(value)?"f64":"i64";}
            }
            put(["write",path,value,type,op==="append_file"]);
          } else if (op==="array") {
            if (!valid(a) || scopes.at(-1).has(a) || !Array.isArray(b) || !b.length || fn.cells+b.length>192)
              bad("Tableau invalide ou plus de 192 éléments locaux");
            const values=b.map(v=>integer(expression(v)));
            const slot={base:fn.cells,length:values.length};
            scopes.at(-1).set(a,slot);fn.cells+=values.length;
            put(["array",slot,values]);
          } else if (op==="put") {
            const slot=lookup(a,true);
            put(["put",slot,integer(expression(b)),convert(expression(c),slot.type)]);
          } else if (op==="let" || op==="set") {
            const value=expression(b);
            const slot=op==="let"?declare(a,!c||c==="auto"?(floating(value)?"f64":"i64"):c):lookup(a);
            put(["set",slot,convert(value,fn.locals[slot])]);
          } else if (op==="if") {
            const test=truth(expression(a)),yes=nested(b,2),no=nested(c===undefined?[]:c,3);
            // A buffer must still be released at the end of its lexical block.
            if (optimize && typeof test==="bigint" && !(test?yes:no).some(row=>row[0]==="new")) {
              stats.deadBlocks++; (test?yes:no).forEach(put);
            }
            else put(["if",test,yes,no]);
          } else if (op==="while") {
            const test=truth(expression(a)),body=nested(b,2,loop+1);
            if (optimize && test===0n) stats.deadBlocks++;
            else put(["while",test,body]);
          } else if (op==="for") {
            const lo=integer(expression(b)),hi=integer(expression(c));
            scopes.push(new Map());
            const i=declare(a);
            if (fn.locals.length>=128) bad("128 variables maximum, bornes de boucle comprises");
            const end=fn.locals.push(64)-1;
            const body=nested(d,4,loop+1);
            scopes.pop();
            if (optimize && typeof lo==="bigint" && typeof hi==="bigint" && lo>=hi) stats.deadBlocks++;
            else put(["for",i,end,lo,hi,body]);
          } else if (op==="text") {
            if (typeof a!=="string" || a.length>4096) bad("Texte invalide");
            put(row);
          } else if (op==="break" || op==="continue") {
            if (!loop) bad(op+" hors d’une boucle");
            put(row);
          } else {
            const value=expression(a);
            put([op==="print" && floating(value)?"printF":op,op==="return"?convert(value,fn.returns):value]);
          }
          if (optimize && ["break","continue","return"].includes(op)) stopped=true;
        }
        if (scope) scopes.pop();
        return out;
      }
      fn.body=block(f.body,0,0,false);
    }
    if (optimize) {
      // Only inline small leaf expressions with side-effect-free arguments.
      // Skip recursive programs so the call-depth guard remains observable.
      const active=new Set(),done=new Set();
      function cycle(x) {
        if (!Array.isArray(x)) return false;
        if (x[0]==="call") {
          const name=x[1];
          if (active.has(name)) return true;
          if (!done.has(name)) {
            active.add(name);
            if (cycle(table.get(name).body)) return true;
            active.delete(name);done.add(name);
          }
        }
        return x.some(cycle);
      }
      if (!cycle(["call","main"])) {
        const leaves=new Map();
        for (const [name,fn] of table) {
          if (fn.body.length!==1 || fn.body[0][0]!=="return") continue;
          let size=0;
          function small(x) {
            if (++size>12) return false;
            if (typeof x==="bigint" || x[0]==="get") return true;
            return (binary.has(x[0]) || ["not","neg"].includes(x[0])) && x.slice(1).every(small);
          }
          if (small(fn.body[0][1])) leaves.set(name,fn.body[0][1]);
        }
        function inline(x) {
          if (!Array.isArray(x)) return x;
          if (x[0]==="call" && leaves.has(x[1]) &&
              x.slice(2).every(arg=>typeof arg==="bigint" || arg[0]==="get")) {
            stats.inlined++;
            function subst(y) {
              if (!Array.isArray(y)) return y;
              if (y[0]==="get") return x[2+y[1]];
              return y.map(subst);
            }
            return subst(leaves.get(x[1]));
          }
          return x.map(inline);
        }
        for(const fn of table.values()) fn.body=inline(fn.body);
      }
      const used=new Set();
      function visit(x) {
        if (!Array.isArray(x)) return;
        if (x[0]==="call" && !used.has(x[1])) {
          used.add(x[1]); visit(table.get(x[1]).body);
        }
        x.forEach(visit);
      }
      visit(["call","main"]);
      for (const key of table.keys()) if (!used.has(key)) { table.delete(key); stats.unusedFunctions++; }
    }
    return {table,stats};
  }

  const capacity=1048576;
  function decimal(value) {
    if (Object.is(value,-0)) return "-0";
    if (!value) return "0";
    const [digits,exp]=value.toExponential(14).split("e"),e=Number(exp);
    if(e>=-4 && e<15) return String(Number(value.toPrecision(15)));
    return digits.replace(/\.?0+$/,"")+"e"+(e<0?"-":"+")+String(Math.abs(e)).padStart(2,"0");
  }
  // The default preview uses an in-memory filesystem. Only the explicit
  // run-files CLI can provide a host adapter; JSON requests cannot enable it.
  function run(source,args=[],files={},host=null) {
    return runPrepared(prepare(source,false),args,files,host);
  }
  function runPrepared({table},args=[],files={},host=null) {
    if (!Array.isArray(args)) fail("ARGS","Liste d’arguments attendue");
    const utf8=new TextEncoder(),disk=new Map(),outputs=new Set();
    const ioError=path=>fail("FILE","Erreur de fichier : "+path,{exitCode:77,path});
    if(!files || typeof files!=="object" || Array.isArray(files)) fail("FILES","Dictionnaire de fichiers attendu");
    let ioBudget=64*capacity;
    function charge(bytes) {
      ioBudget-=bytes;
      if(ioBudget<0) fail("LIMIT","Limite de fichiers virtuels atteinte");
    }
    for (const [k,v] of Object.entries(files)) {
      if(typeof v!=="string" && !Array.isArray(v)) fail("FILES","Texte ou octets attendus",{path:k});
      if(v.length>capacity) ioError(k);
      if(Array.isArray(v) && !v.every(b=>Number.isInteger(b)&&b>=0&&b<=255))
        fail("FILES","Octets attendus",{path:k});
      const data=typeof v==="string"?utf8.encode(v):Uint8Array.from(v);
      if(data.length>capacity) ioError(k);
      charge(data.length);
      disk.set(k,data);
    }
    function read(path) {
      try {
        const data=host?host.read(path):disk.get(path);
        if (!data || data.length>capacity) ioError(path);
        return data;
      } catch {ioError(path);}
    }
    function write(path,data,append) {
      if(host) {
        try {return host.write(path,data,append);} catch {ioError(path);}
      }
      const prev=append?disk.get(path):null;
      const size=(prev?.length??0)+data.length;
      if(size>capacity) ioError(path);
      charge(size);
      const bytes=new Uint8Array(size);
      if(prev) bytes.set(prev);
      bytes.set(data,size-data.length);disk.set(path,bytes);outputs.add(path);
    }
    let stdout="",budget=1000000,live=0,allocated=0;
    const memoryError=()=>fail("MEMORY","Allocation impossible",{exitCode:74});
    const rangeError=()=>fail("FLOAT","Décimal hors limites",{exitCode:75});
    function finite(v) {if(!Number.isFinite(v)) rangeError();return v;}
    function tick() { if (--budget<0) fail("LIMIT","Limite de prévisualisation atteinte"); }
    function call(name,values,depth) {
      if (depth>256) fail("RECURSION","Trop d’appels imbriqués",{exitCode:71});
      const fn=table.get(name);
      const cells=[],heap=new Map();
      function buffer(slot) {
        const data=heap.get(slot);
        if (!data) fail("FREED","Tableau déjà libéré",{exitCode:76});
        return data;
      }
      function release(slot) {
        live-=buffer(slot).byteLength;heap.delete(slot);
      }
      function alloc(slot,size) {
        if (size<0 || size>capacity) memoryError();
        const Type=slot.type==="u8"?Uint8Array:slot.type==="f64"?Float64Array:BigInt64Array;
        const bytes=Number(size)*Type.BYTES_PER_ELEMENT;
        live+=bytes;allocated+=bytes;
        if(live>67108864 || allocated>268435456) memoryError();
        const data=new Type(Number(size));heap.set(slot,data);return data;
      }
      function create(slot,source,op) {
        if(op==="read_file" || op==="read_numbers") {
          const bytes=read(source);
          if (op==="read_file") {alloc(slot,bytes.length).set(bytes);return;}
          const text=new TextDecoder("utf-8",{ignoreBOM:true}).decode(bytes);
          const items=text.split(/[ \t\r\n\v\f]+/).filter(Boolean);
          const data=alloc(slot,items.length);
          items.forEach((s,i)=>{
            if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s))
              fail("NUMBER","Nombre invalide",{exitCode:78});
            data[i]=finite(Number(s));
          });
        } else alloc(slot,ev(source));
      }
      function address(slot,index) {
        const n=ev(index);
        const length=slot.heap?buffer(slot).length:slot.length;
        if (n<0n || n>=length) fail("BOUNDS","Indice hors limites",{exitCode:73});
        return (slot.heap?0:slot.base)+Number(n);
      }
      function ev(x) {
        tick();
        if (typeof x==="bigint") return x;
        const [op,a,b,c]=x;
        if (op==="get") return values[a];
        if (op==="float") return a;
        if (op==="domain") fail("DOMAIN","Argument hors domaine",{exitCode:81});
        if (op==="choose" || op==="chooseF") return ev(a)?ev(b):ev(c);
        if (op==="fold") {block(a);return values[b];}
        if (op==="f64") return Number(ev(a));
        if (op==="i64") {
          const v=ev(a);
          if(v<-(2**63) || v>=2**63) rangeError();
          return BigInt(Math.trunc(v));
        }
        if (op==="fneg") return -ev(a);
        if (op==="fcmp") return calc(a,ev(b),ev(c));
        if (op==="fop") {
          const l=ev(b),r=ev(c);
          if (a==="div" && r===0) fail("DIV_ZERO","Division par zéro",{exitCode:70});
          return finite(a==="add"?l+r:a==="sub"?l-r:a==="mul"?l*r:l/r);
        }
        if (op==="len") return BigInt(buffer(a).length);
        if (op==="at") {
          const i=address(a,b);
          if (!a.heap) return cells[i];
          return a.type==="u8"?BigInt(buffer(a)[i]):buffer(a)[i];
        }
        if (op==="call") return call(a,x.slice(2).map(ev),depth+1);
        if (op==="arg") {
          const fallback=ev(b),s=String(args[a] ?? "");
          return /^[+-]?\d+$/.test(s)?wrap(BigInt(s)):fallback;
        }
        const left=ev(a);
        if (op==="and" && !left) return 0n;
        if (op==="or" && left) return 1n;
        return calc(op,left,b===undefined?undefined:ev(b));
      }
      function block(rows) {
        const owned=[];
        try {
        for (const [op,a,b,c,d,e] of rows) {
          tick();
          if (op==="return") return ev(a);
          if (op==="set") values[a]=fn.locals[a]==="f64"?ev(b):BigInt.asIntN(fn.locals[a],ev(b));
          if (op==="new") {create(a,b,c);owned.push(a);}
          if (op==="free") release(a);
          if (op==="resize") {
            const old=buffer(a),size=ev(b);
            release(a);const data=alloc(a,size);data.set(old.subarray(0,data.length));
          }
          if (op==="write") {
            const data=c==="u8"?buffer(b):utf8.encode(c==="text"?b:c==="f64"?decimal(ev(b)):String(ev(b)));
            write(a,data,d);
          }
          if (op==="array") b.forEach((v,i)=>{ cells[a.base+i]=ev(v); });
          if (op==="put") {
            const i=address(a,b),v=ev(c);
            if (a.heap) buffer(a)[i]=a.type==="u8"?Number(v&255n):v;
            else cells[i]=v;
          }
          if (op==="do") ev(a);
          if (op==="break" || op==="continue") return op;
          if (op==="text" || op==="print" || op==="printF") {
            // Evaluate first: a nested function may print before returning.
            const line=op==="text"?a:op==="printF"?decimal(ev(a)):String(ev(a));
            stdout+=line+"\r\n";
            if (stdout.length>1048576) fail("LIMIT","Sortie trop longue");
          }
          if (op==="if") {
            const result=block(ev(a)?b:c);
            if (result!==undefined) return result;
          }
          if (op==="while" || op==="for") {
            if (op==="for") { values[a]=ev(c); values[b]=ev(d); }
            while (op==="for"?values[a]<values[b]:ev(a)) {
              tick();
              const result=block(op==="for"?e:b);
              if (result==="break") break;
              if (typeof result==="bigint" || typeof result==="number") return result;
              if (op==="for") values[a]=wrap(values[a]+1n);
            }
          }
        }
        } finally {for(const slot of owned) if(heap.has(slot)) release(slot);}
      }
      return block(fn.body) ?? (fn.returns==="f64"?0:0n);
    }
    const result=call("main",[],1);
    const report={stdout,exitCode:Number(BigInt.asUintN(32,result)),value:String(result)};
    if(outputs.size) report.files=Object.fromEntries([...outputs].map(k=>{
      const bytes=disk.get(k);
      try {return [k,new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes)];}
      catch {return [k,[...bytes]];}
    }));
    return report;
  }
  return {parse,prepare,run,runPrepared,guide:std.guide,brief:std.brief,math:std.names};
})();
if (typeof module!=="undefined") module.exports=NOAProgram;
