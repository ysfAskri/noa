"use strict";
// Surface syntax and structured JSON share one checked, lexical IR.
const NOAProgram = (() => {
  function fail(code,message,where={}) { throw Object.assign(Error(message),{code,...where}); }
  const ops = {
    "||":["or",1],"&&":["and",2],"==":["eq",3],"!=":["ne",3],
    "<":["lt",4],"<=":["le",4],">":["gt",4],">=":["ge",4],
    "+":["add",5],"-":["sub",5],"*":["mul",6],"/":["div",6],"%":["mod",6]
  };
  const binary = new Set(Object.values(ops).map(a=>a[0]));
  const valid = s => typeof s==="string" && /^[A-Za-z_][A-Za-z_0-9]{0,62}$/.test(s);
  function parse(source) {
    if (typeof source!=="string" || source.length>262144) fail("SOURCE","Source attendue, 256 K caractères maximum");
    const re = /\s+|\/\/[^\n]*|"(?:[^"\\\n]|\\.)*"|\d+|[A-Za-z_]\w*|\.\.|==|!=|<=|>=|&&|\|\||./gy;
    const tokens = [];
    for (const m of source.matchAll(re)) {
      if (!/^(?:\s|\/\/)/.test(m[0])) tokens.push({value:m[0],at:m.index});
    }
    let pos=0;
    const peek = () => tokens[pos]?.value;
    function syntax(message) {
      const prefix=source.slice(0,tokens[pos]?.at ?? source.length);
      const line=prefix.split("\n").length,column=prefix.length-prefix.lastIndexOf("\n");
      fail("SYNTAX",message+" ("+line+","+column+")",{line,column});
    }
    function take(s) { if (peek()===s) { pos++; return true; } return false; }
    function expect(s) { if (!take(s)) syntax("Attendu : "+s); }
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
    function expr(min=0) {
      let x;
      if (take("(")) { x=expr(); expect(")"); }
      else if (take("-")) x=["neg",expr(7)];
      else if (take("!")) x=["not",expr(7)];
      else if (/^\d+$/.test(peek())) x=["int",tokens[pos++].value];
      else {
        const id=name();
        if (take("[")) { x=["at",id,expr()]; expect("]"); }
        else if (peek()!=="(") x=id;
        else {
          const values=args(expr);
          x=id==="arg" || id==="len" ? [id,...values] : ["call",id,...values];
        }
      }
      while (Object.hasOwn(ops,peek()) && ops[peek()][1]>=min) {
        const [op,rank]=ops[tokens[pos++].value];
        x=[op,x,expr(rank+1)];
      }
      return x;
    }
    function block() {
      const rows=[]; expect("{");
      while (!take("}")) {
        if (take("if")) {
          const cond=expr(),yes=block();
          rows.push(["if",cond,yes,take("else")?block():[]]);
        } else if (take("while")) rows.push(["while",expr(),block()]);
        else if (take("for")) {
          const id=name(); expect("in"); const start=expr(); expect("..");
          rows.push(["for",id,start,expr(),block()]);
        } else {
          if (take("let")) {
            const id=name(), type=take(":") ? name() : "i64";
            expect("=");
            if (take("[")) {
              if (type!=="i64") syntax("Tableau i64 attendu");
              const items=[expr()];
              while (take(",")) items.push(expr());
              expect("]");rows.push(["array",id,items]);
            } else rows.push(["let",id,expr(),type]);
          } else if (take("return")) rows.push(["return",expr()]);
          else if (peek()==="break" || peek()==="continue") rows.push([tokens[pos++].value]);
          else if (take("print")) {
            expect("(");
            if (peek()?.startsWith('"')) {
              let s;
              try { s=JSON.parse(peek()); } catch { syntax("Chaîne invalide"); }
              pos++; rows.push(["text",s]);
            } else rows.push(["print",expr()]);
            expect(")");
          } else if (tokens[pos+1]?.value==="[") {
            const id=name();expect("[");const index=expr();expect("]");expect("=");
            rows.push(["put",id,index,expr()]);
          } else if (tokens[pos+1]?.value==="=") {
            const id=name(); expect("="); rows.push(["set",id,expr()]);
          } else rows.push(["do",expr()]);
          expect(";");
        }
      }
      return rows;
    }
    const functions=Object.create(null);
    while (pos<tokens.length) {
      expect("fn"); const id=name();
      if (Object.hasOwn(functions,id)) syntax("Fonction répétée : "+id);
      functions[id]={params:args(name),body:block()};
    }
    return {functions};
  }

  const wrap = x => BigInt.asIntN(64,x);
  function calc(op,a,b) {
    switch (op) {
      case "add": return wrap(a+b);
      case "sub": return wrap(a-b);
      case "mul": return wrap(a*b);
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
    for (const [id,f] of entries) {
      if (!valid(id) || ["arg","len"].includes(id) || !Array.isArray(f?.params) || f.params.length>4 ||
          (id==="main" && f.params.length) || !Array.isArray(f.body))
        fail("FUNCTION","Signature invalide",{function:id});
      table.set(id,{name:id,arity:f.params.length,locals:[],cells:0,body:[]});
    }
    let budget=24000;
    for (const [id,f] of entries) {
      const fn=table.get(id), scopes=[new Map()];
      function bad(message) { fail("COMPILE",id+" · "+message,{function:id}); }
      function declare(name,type="i64") {
        const scope=scopes.at(-1);
        if (!valid(name) || scope.has(name) || !["i8","i16","i32","i64"].includes(type))
          bad("Variable ou type invalide : "+name);
        const slot=fn.locals.length;
        if (slot>=128) bad("128 variables maximum");
        scope.set(name,slot); fn.locals.push(Number(type.slice(1)));
        return slot;
      }
      function lookup(name,array=false) {
        for(let i=scopes.length-1;i>=0;i--) if(scopes[i].has(name)) {
          const value=scopes[i].get(name);
          if (array!==(typeof value==="object")) bad("Type incompatible : "+name);
          return value;
        }
        bad("Variable inconnue : "+name);
      }
      for(const p of f.params) declare(p);
      function expression(x,depth=0) {
        if (--budget<0 || depth>80) bad("Expression trop complexe");
        if (typeof x==="string") return ["get",lookup(x)];
        if (Number.isSafeInteger(x)) return BigInt(x);
        if (!Array.isArray(x)) bad("Expression invalide");
        const [op,a,b]=x, sub=y=>expression(y,depth+1);
        if (op==="int" && x.length===2 && typeof a==="string" && /^-?\d{1,20}$/.test(a)) return wrap(BigInt(a));
        if (op==="at" && x.length===3) return ["at",lookup(a,true),sub(b)];
        if (op==="len" && x.length===2) return BigInt(lookup(a,true).length);
        if (op==="call") {
          if (!table.has(a) || x.length!==table.get(a).arity+2) bad("Appel invalide : "+a);
          return ["call",a,...x.slice(2).map(sub)];
        }
        if (op==="arg" && (x.length===2 || x.length===3)) {
          if (!Number.isSafeInteger(a) && !(Array.isArray(a) && a[0]==="int"))
            bad("Indice arg littéral attendu");
          const slot=sub(a);
          if (typeof slot!=="bigint" || slot<0n || slot>63n) bad("Indice arg attendu entre 0 et 63");
          return ["arg",Number(slot),sub(x.length===3?b:0)];
        }
        const unary=op==="neg" || op==="not";
        if (unary ? x.length!==2 : !binary.has(op) || x.length!==3) bad("Expression invalide : "+op);
        const l=sub(a),r=unary?undefined:sub(b);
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
      function block(rows,loop=0,depth=0,scope=true) {
        if (!Array.isArray(rows) || depth>48) bad("Bloc invalide ou trop profond");
        if (scope) scopes.push(new Map());
        const out=[];
        let stopped=false;
        for (const row of rows) {
          if (--budget<0 || !Array.isArray(row)) bad("Instruction invalide ou limite dépassée");
          const [op,a,b,c,d]=row;
          const arity={let:[3,4],set:[3],array:[3],put:[4],if:[3,4],while:[3],for:[5],break:[1],continue:[1],
            return:[2],print:[2],text:[2],do:[2]};
          if (!Object.hasOwn(arity,op) || typeof op!=="string" || !arity[op].includes(row.length))
            bad("Instruction inconnue ou nombre d’arguments incorrect");
          const put = s => { if (!stopped) out.push(s); };
          if (op==="array") {
            if (!valid(a) || scopes.at(-1).has(a) || !Array.isArray(b) || !b.length || fn.cells+b.length>192)
              bad("Tableau invalide ou plus de 192 éléments locaux");
            const values=b.map(v=>expression(v));
            const slot={base:fn.cells,length:values.length};
            scopes.at(-1).set(a,slot);fn.cells+=values.length;
            put(["array",slot,values]);
          } else if (op==="put") {
            put(["put",lookup(a,true),expression(b),expression(c)]);
          } else if (op==="let" || op==="set") {
            const value=expression(b);
            put(["set",op==="let"?declare(a,c):lookup(a),value]);
          } else if (op==="if") {
            const test=expression(a),yes=block(b,loop,depth+1),no=block(c===undefined?[]:c,loop,depth+1);
            if (optimize && typeof test==="bigint") { stats.deadBlocks++; (test?yes:no).forEach(put); }
            else put(["if",test,yes,no]);
          } else if (op==="while") {
            const test=expression(a),body=block(b,loop+1,depth+1);
            if (optimize && test===0n) stats.deadBlocks++;
            else put(["while",test,body]);
          } else if (op==="for") {
            const lo=expression(b),hi=expression(c);
            scopes.push(new Map());
            const i=declare(a);
            if (fn.locals.length>=128) bad("128 variables maximum, bornes de boucle comprises");
            const end=fn.locals.push(64)-1;
            const body=block(d,loop+1,depth+1);
            scopes.pop();
            if (optimize && typeof lo==="bigint" && typeof hi==="bigint" && lo>=hi) stats.deadBlocks++;
            else put(["for",i,end,lo,hi,body]);
          } else if (op==="text") {
            if (typeof a!=="string" || a.length>4096) bad("Texte invalide");
            put(row);
          } else if (op==="break" || op==="continue") {
            if (!loop) bad(op+" hors d’une boucle");
            put(row);
          } else put([op,expression(a)]);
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
            return !["call","arg","at"].includes(x[0]) && x.slice(1).every(small);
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

  // Independent interpreter used for preview and differential tests.
  function run(source,args=[]) {
    const {table}=prepare(source,false);
    if (!Array.isArray(args)) fail("ARGS","Liste d’arguments attendue");
    let stdout="",budget=1000000;
    function tick() { if (--budget<0) fail("LIMIT","Limite de prévisualisation atteinte"); }
    function call(name,values,depth) {
      if (depth>256) fail("RECURSION","Trop d’appels imbriqués",{exitCode:71});
      const fn=table.get(name);
      const cells=[];
      function address(slot,index) {
        const n=ev(index);
        if (n<0n || n>=slot.length) fail("BOUNDS","Indice hors limites",{exitCode:73});
        return slot.base+Number(n);
      }
      function ev(x) {
        tick();
        if (typeof x==="bigint") return x;
        const [op,a,b]=x;
        if (op==="get") return values[a];
        if (op==="at") return cells[address(a,b)];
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
        for (const [op,a,b,c,d,e] of rows) {
          tick();
          if (op==="return") return ev(a);
          if (op==="set") values[a]=BigInt.asIntN(fn.locals[a],ev(b));
          if (op==="array") b.forEach((v,i)=>{ cells[a.base+i]=ev(v); });
          if (op==="put") cells[address(a,b)]=ev(c);
          if (op==="do") ev(a);
          if (op==="break" || op==="continue") return op;
          if (op==="text" || op==="print") {
            // Evaluate first: a nested function may print before returning.
            const line=op==="text"?a:String(ev(a));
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
              if (typeof result==="bigint") return result;
              if (op==="for") values[a]=wrap(values[a]+1n);
            }
          }
        }
      }
      return block(fn.body) ?? 0n;
    }
    const result=call("main",[],1);
    return {stdout,exitCode:Number(BigInt.asUintN(32,result)),value:String(result)};
  }
  return {parse,prepare,run};
})();
if (typeof module!=="undefined") module.exports=NOAProgram;
