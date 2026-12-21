"use strict";
// NØA 0.8 — no host code evaluation, no global registry of user operations.
const NOA = (() => {
  const wasm = typeof module !== "undefined" ? require("./wasm") : NOAWasm;
  const native = typeof module !== "undefined" ? require("./native") : NOANative;
  const x64 = typeof module !== "undefined" ? require("./x64") : NOAX64;
  const lang = typeof module !== "undefined" ? require("./program") : NOAProgram;
  const exe = typeof module !== "undefined" ? require("./exe") : NOAExe;
  const {compact,pack} = typeof module !== "undefined" ? require("./compact") : NOACompact;
  const agents = typeof module !== "undefined" ? require("./agents") : NOAAgents;
  const structured = p => typeof p==="string" || (p && Object.hasOwn(p,"functions"));
  const limits = Object.freeze({nodes:64, list:4096, definitions:32, params:8, steps:512});
  const validId = id => Number.isSafeInteger(id) && id >= 0;
  const record = x => x !== null && typeof x === "object" && !Array.isArray(x);
  const copy = x => Array.isArray(x) ? [...x] : x;
  const fail = (code, message, context = {}) => {
    throw Object.assign(new Error(message), {code, ...context});
  };

  function checked(value, context) {
    if (Array.isArray(value) && value.length > limits.list)
      fail("LIST_LIMIT", "Maximum 4096 valeurs par liste", context);
    if (Array.isArray(value) ? ![...value].every(Number.isFinite) : !Number.isFinite(value))
      fail("NON_FINITE", "Nombre ou liste de nombres finis attendu", context);
    return value;
  }

  const ops = {
    input:  [[], "auto", x => x],
    even:   [["list"], "list", a => a.filter(x => x % 2 === 0)],
    odd:    [["list"], "list", a => a.filter(x => Math.abs(x % 2) === 1)],
    square: [["list"], "list", a => a.map(x => x*x)],
    sort:   [["list"], "list", a => [...a].sort((x,y) => x-y)],
    sum:    [["list"], "num", a => a.reduce((x,y) => checked(x+y),0)],
    count:  [["list"], "num", a => a.length],
    add:    [["num","num"], "num", (a,b) => a+b],
    sub:    [["num","num"], "num", (a,b) => a-b],
    mul:    [["num","num"], "num", (a,b) => a*b],
    div:    [["num","num"], "num", (a,b) => {
      if (!b) fail("DIV_ZERO", "Division par zéro");
      return a/b;
    }]
  };

  function describe() {
    return {
      version:"0.8", limits,
      requests:{
        describe:[], guide:["task?","terse?"], check:["program","allowFiles?"], run:["program","backend?","args?","files?"], trace:["program"],
        parse:["program"], emitExe:["program","optimize?","target?"],
        compact:["program"],pack:["program"],repair:["program","cases","holdout?","allowFiles?","maxAttempts?"],
        select:["candidates","cases","holdout?","repair?","allowFiles?","maxAttempts?","targets?"],
        compile:["program","cases","targets?","optimize?","allowFiles?"],
        patch:["program","edits"], factor:["program","name?"], verify:["program","cases"],
        synthesize:["cases","maxDepth?"], emitC:["program"], emitX64:["program","variant?"],
        tune:["program"],
        audit:["program","reference","domain","backend?"]
      },
      example:{action:"run",program:{nodes:[[0,"input",[1,2,3]],[1,"sum",0]],out:1}},
      edit:{id:1,was:"sum",op:"count",args:[0]},
      test:{inputs:{"0":[1,2,3]},expected:6},
      synthesis:"1–16 cases. One list at ID 0, up to 128 items per list. Unary pipelines of length 1–5.",
      backends:["js","wasm","auto"],
      native:"emitX64 produces a Windows x64 DLL. tune and run/auto require local Node and Python x64 on Windows.",
      executable:"emitExe accepts .noa text or {functions:{main:{params:[],body:[]}}}. Default windows-x64, optimized.",
      structured:{
        guide:lang.guide,math:[...lang.math],reductions:["sum","prod","min","max","count"],
        kernel:{prefix:"#",params:["a","b","c"],example:"#sum(D,d*d)",range:"sum(expr) uses i=1..a inclusive",digits:"D=digits(a)"},
        compact:{prefix:"@",example:"@n:=arg(0);s:=0;for i:1..n+1{s+=i}^s",
          rules:["implicit main","helpers first","x:=value declares","x+=y updates","^value returns","bare final expression returns","semicolon allowed after blocks"]},
        repair:{maxAttempts:96,defaultAttempts:48,example:{action:"repair",program:"@x:=arg(0);^x+x",
          cases:[{args:[3],expected:{value:"9"}},{args:[5],expected:{value:"25"}}]}},
        select:{candidates:"2–8 distinct {name, program} objects",cases:"1–16, optional 1–16 holdout",
          engine:"VM, median of seven timed suites after validation. Native timing requires the explicit CLI flag --native."},
        targets:["windows-x64","linux-x64"],types:["i8","i16","i32","i64","f64"],
        buffers:["alloc","alloc_f64","bytes","resize","free","len"],
        files:["read_file","read_numbers","write_file","append_file"],
          entry:{functions:{main:{params:[],body:[["return",0]]}}},
          expressions:{
            variables:"A string names a scalar. Bare numbers are safe integers.",
            literals:[["int","9223372036854775807"],["float",1.25]],
            binary:["add","sub","mul","div","mod","power","band","bor","shl","shr","lt","le","gt","ge","eq","ne","and","or"],
            conditional:["choose","test","yes","no"],
            unary:["neg","not","i64","f64"],
            access:[["arg",0,10],["call","fnName","arg1"],["at","buffer","i"],["len","buffer"]]
          },
          statements:[
            ["let","name","expr","type?"],["set","name","expr"],["array","name",["expr"]],
            ["put","name","index","expr"],["if","test","thenBlock","elseBlock?"],
            ["for","i","start","exclusiveEnd","block"],["while","test","block"],["break"],["continue"],
            ["alloc","name","length"],["alloc_f64","name","length"],["bytes","name","length"],
            ["free","name"],["resize","name","length"],["read_file","name","path"],["read_numbers","name","path"],
            ["write_file","path","exprOrBytes"],["append_file","path",["string","text"]],
            ["print","expr"],["text","text"],["do","expr"],["return","expr"]
          ],
          limits:{cases:64,fileBytes:1048576,bufferElements:1048576,params:4,functions:128,callDepth:256},
        fileMode:"run and verify use virtual files only. check lists possible file effects.",
          allowFiles:"Optional for check and compile. Exact paths grouped by reads, writes and appends. {} denies all file effects. Static check only.",
        compile:"Check effects, verify cases in isolation, return artifacts only on success. No disk access.",
        example:{action:"run",program:{functions:{main:{params:[],body:[
          ["read_numbers","a","in.txt"],["write_file","out.txt",["at","a",0]] ]}}},
          files:{"in.txt":"1.25 2.5"}},
        test:{files:{"in.txt":"1.25"},expected:{exitCode:0,files:{"out.txt":"1.25"}}},
        runtimeErrors:{70:"DIV_ZERO",71:"RECURSION",72:"OUTPUT",73:"BOUNDS",74:"MEMORY",
            75:"FLOAT",76:"FREED",77:"FILE",78:"NUMBER",81:"DOMAIN"}
      },
      program:"{nodes: [[id, op, ...args]], out: id, defs?: {name: {params, nodes, out}}}",
      operands:"input takes a literal. Other arguments are node IDs. Parameter IDs start at 0 in each definition.",
      types:["num", "list"],
      operations:Object.fromEntries(Object.entries(ops).map(([name,[args,result]]) =>
        [name, {args:name === "input" ? ["literal"] : [...args], result}]))
    };
  }

  function checkName(name) {
    if (typeof name !== "string" || !/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(name) || name in ops)
      fail("BAD_NAME", "Nom d’opération invalide ou réservé", {scope:name});
  }

  // Resolve types and count work BEFORE expansion. A small chain of definitions
  // can otherwise expand to an exponential number of instructions.
  function analyze(program) {
    if (!record(program)) fail("PROGRAM", "Objet programme attendu");
    const {defs = {}} = program;
    if (!record(defs) || Object.keys(defs).length > limits.definitions)
      fail("DEFS", "Maximum 32 définitions dans defs");
    const names = Object.keys(defs);
    names.forEach(checkName);
    const resolved = new Map(), pending = new Set();

    function definition(name) {
      if (pending.has(name)) fail("RECURSION", "Définition récursive : "+name, {scope:name});
      if (resolved.has(name)) return resolved.get(name);
      pending.add(name);
      const body = defs[name], params = body?.params;
      if (!Array.isArray(params) || params.length > limits.params ||
          [...params].some(t => t !== "num" && t !== "list"))
        fail("PARAMS", "Paramètres attendus : num ou list (8 maximum)", {scope:name});
      const result = graph(body, name, params);
      pending.delete(name);
      resolved.set(name, result);
      return result;
    }

    function graph(body, scope, params) {
      const {nodes, out} = body;
      if (!Array.isArray(nodes) || !nodes.length || nodes.length > limits.nodes)
        fail("NODE_LIMIT", "Il faut entre 1 et 64 nœuds", {scope});
      const lookup = new Map(), order = [], active = new Set(), used = new Set();
      params.forEach((type,id) => lookup.set(id, {id,type,param:true}));
      for (const row of nodes) {
        if (!Array.isArray(row)) fail("ROW", "Nœud invalide", {scope});
        const [id, op, ...args] = row;
        if (!validId(id) || lookup.has(id))
          fail("ID", "Identifiant invalide ou répété", {scope,id});
        if (typeof op !== "string" || !(Object.hasOwn(ops,op) || Object.hasOwn(defs,op)))
          fail("UNKNOWN_OP", "Opération inconnue", {scope,id,op});
        lookup.set(id,{id,op,args});
      }
      let size = 0;
      function visit(id, from) {
        const node = lookup.get(id);
        if (!node) fail("REF", "Référence absente", {scope,id:from,ref:id});
        if (node.param) { used.add(id); return node; }
        if (node.type) return node;
        if (active.has(id)) fail("CYCLE", "Cycle au nœud "+id, {scope,id});
        active.add(id);
        const {op,args} = node, context = {scope,id,op};
        const callee = Object.hasOwn(defs,op) ? definition(op) : null;
        const [types, result] = callee ? [callee.params, callee.type] : ops[op];
        const arity = op === "input" ? 1 : types.length;
        if (args.length !== arity)
          fail("ARITY", "Nombre d’arguments incorrect", {...context,expected:arity,actual:args.length});
        if (op === "input") {
          const value = checked(args[0], context);
          node.type = Array.isArray(value) ? "list" : "num";
          args[0] = copy(value);
        } else {
          args.forEach((ref,i) => {
            const dep = visit(ref,id);
            if (dep.type !== types[i])
              fail("TYPE", "Argument "+(i+1)+" : "+(types[i]==="num"?"nombre attendu":"liste attendue"),
                {...context,argument:i,ref,expected:types[i],actual:dep.type});
          });
          node.type = result;
        }
        size += 1 + (callee?.size ?? 0);
        if (size > limits.steps) fail("STEP_LIMIT", "Maximum 512 étapes après expansion", context);
        active.delete(id);
        order.push(node);
        return node;
      }
      if (!validId(out) || out < params.length || !lookup.has(out))
        fail("OUTPUT", "Sortie absente ou invalide", {scope,ref:out});
      const type = visit(out).type;
      for (const [id,node] of lookup) {
        if (node.param ? !used.has(id) : !node.type)
          fail("UNUSED", "Des nœuds ou paramètres ne contribuent pas à la sortie", {scope,id});
      }
      return {order, out, type, params, size};
    }
    names.forEach(definition);
    return {main:graph(program,null,[]), resolved};
  }

  function compile(program) {
    const {main, resolved} = analyze(program);
    const plan = [], depths = new Map();
    function expand(graph, prefix, bindings) {
      const key = id => id < bindings.length ? bindings[id] : prefix ? prefix+id : id;
      for (const n of graph.order) {
        const {op,type} = n, id = key(n.id);
        const args = op === "input" ? n.args : n.args.map(key);
        const node = {id,op,args,type};
        if (resolved.has(op)) {
          // A call keeps its original ID, while each inner instruction has a
          // unique path. Only this call reads its own local result.
          node.result = expand(resolved.get(op), id+"/", args);
        }
        node.depth = op === "input" ? 0 : 1 + Math.max(-1,...args.map(ref => depths.get(ref)));
        depths.set(id, node.depth);
        plan.push(node);
      }
      return key(graph.out);
    }
    expand(main,"",[]);
    return plan;
  }

  function evaluate({id,op,args,result},values) {
    try {
      if (result !== undefined) return values.get(result);
      if (op === "input") return args[0];
      return checked(ops[op][2](...args.map(ref => values.get(ref))));
    } catch (e) {
      fail(e.code || "RUNTIME", "Nœud "+id+" · "+e.message, {id,op});
    }
  }

  function* steps(program) {
    const values = new Map();
    for (const node of compile(program)) {
      const {id,op} = node, value = evaluate(node,values);
      values.set(id,value);
      yield {id,op,value:copy(value)};
    }
  }

  // Fuse only contiguous, single-consumer chains. A shared intermediate must
  // remain available, and independent branches retain their error order.
  function fuse(plan) {
    const uses = new Map(), optimized = [];
    for (const n of plan) {
      if (n.op === "input") continue;
      for (const ref of n.result === undefined ? n.args : [n.result])
        uses.set(ref,(uses.get(ref) ?? 0)+1);
    }
    for (const n of plan) {
      if (n.op === "sum" || n.op === "count") {
        let start = optimized.length, ref = n.args[0];
        const chain = [n.op];
        while (start && chain.length <= 8) {
          const prev = optimized[start-1];
          if (prev.id !== ref || uses.get(ref) !== 1 || !["even","odd","square"].includes(prev.op)) break;
          chain.unshift(prev.op);
          ref = prev.args[0];
          start--;
        }
        const compute = wasm.kernel(chain);
        if (compute) {
          optimized.length = start;
          optimized.push({id:n.id,ref,compute});
          continue;
        }
      }
      optimized.push(n);
    }
    return optimized;
  }

  function optimize(program,mode) {
    if (typeof module === "undefined")
      fail("PLATFORM","Exécutez cette commande depuis Node.js sous Windows x64");
    return require("./tune").optimize(program,{compile,run},mode);
  }

  function execute(program,backend = "js",args=[],files={}) {
    if (structured(program)) {
      if (backend!=="js") fail("BACKEND","Utilisez emitExe pour compiler un programme .noa");
      return {...lang.run(program,args,files),backend:"js"};
    }
    if (backend === "auto") return optimize(program,"auto");
    if (!["js","wasm"].includes(backend)) fail("BACKEND","Moteur inconnu");
    const plan = compile(program), values = new Map();
    const instructions = backend === "wasm" ? fuse(plan) : plan;
    let kernels = 0, value;
    for (const n of instructions) {
      if (n.compute) {
        value = n.compute(values.get(n.ref));
        // Replay with materialized intermediates to identify the failing node.
        if (!Number.isFinite(value)) return execute(program,"js");
        kernels++;
      } else value = evaluate(n,values);
      values.set(n.id,value);
    }
    return {value,kernels,backend:kernels ? "wasm" : "js"};
  }
  const run = (program,backend) => execute(program,backend).value;

  // Apply a batch to a private copy. Validate the final state only, so an
  // agent can repair an invalid graph or change related types in one edit.
  function patch(program, edits) {
    if (!Array.isArray(edits) || !edits.length || edits.length > limits.steps)
      fail("EDITS", "Liste de modifications attendue");
    const updated = structuredClone(program), seen = new Set();
    for (const edit of edits) {
      if (!record(edit) || !validId(edit.id) || typeof edit.op !== "string" ||
          !Array.isArray(edit.args) || Object.keys(edit).some(k => !["scope","id","was","op","args"].includes(k)))
        fail("EDIT", "Modification invalide");
      const {scope = null,id,was,op,args} = edit;
      if (scope !== null && (typeof scope !== "string" || !Object.hasOwn(updated?.defs ?? {},scope)))
        fail("SCOPE", "Définition inconnue", {scope});
      const rows = (scope === null ? updated : updated.defs[scope])?.nodes;
      const index = Array.isArray(rows) ? rows.findIndex(row => Array.isArray(row) && row[0] === id) : -1;
      if (index < 0) fail("REF", "Référence absente", {scope,id});
      const key = JSON.stringify([scope,id]);
      if (seen.has(key) || (was !== undefined && rows[index][1] !== was))
        fail("CONFLICT", "Modification en conflit", {scope,id,actual:rows[index][1]});
      seen.add(key);
      rows[index] = [id,op,...structuredClone(args)];
    }
    analyze(updated);
    return updated;
  }

  // Find closed, repeated computations over inputs. Nodes are canonicalized
  // by first encounter (parameters) and postorder (operations), not by ID.
  function factor(program, name = "learned") {
    const {main} = analyze(program);
    checkName(name);
    if (Object.hasOwn(program.defs ?? {},name))
      fail("CONFLICT", "Opération déjà définie", {scope:name});
    const lookup = new Map(main.order.map(n => [n.id,n]));
    const users = new Map(main.order.map(n => [n.id,new Set()]));
    for (const n of main.order)
      if (n.op !== "input") for (const ref of n.args) users.get(ref).add(n.id);

    const groups = new Map();
    for (const root of main.order) {
      const inputs = new Set(), body = new Set();
      function collect(id) {
        const node = lookup.get(id);
        if (node.op === "input") { inputs.add(id); return; }
        if (body.has(id)) return;
        node.args.forEach(collect);
        body.add(id);
      }
      collect(root.id);
      if (body.size < 2 || inputs.size > limits.params) continue;
      // Preserve sharing. No consumer outside this region may lose a dependency.
      if ([...body].some(id => id !== root.id && [...users.get(id)].some(u => !body.has(u)))) continue;
      const local = new Map([...inputs,...body].map((id,i) => [id,i]));
      const def = {
        params:[...inputs].map(id => lookup.get(id).type),
        nodes:[...body].map(id => {
          const {op,args} = lookup.get(id);
          return [local.get(id),op,...args.map(ref => local.get(ref))];
        }),
        out:local.get(root.id)
      };
      const key = JSON.stringify(def);
      if (!groups.has(key)) groups.set(key,{def, matches:[]});
      groups.get(key).matches.push({root:root.id,body,inputs});
    }

    const best = [...groups.values()]
      .filter(g => g.matches.length >= 2)
      .sort((a,b) => b.matches.length*(b.def.nodes.length-1) - a.matches.length*(a.def.nodes.length-1))[0];
    if (!best) return {program:structuredClone(program), extracted:null};
    const updated = structuredClone(program);
    const remove = new Set(), calls = new Map();
    for (const {root,body,inputs} of best.matches) {
      calls.set(root,[root,name,...inputs]);
      for (const id of body) if (id !== root) remove.add(id);
    }
    updated.nodes = updated.nodes.filter(([id]) => !remove.has(id)).map(row => calls.get(row[0]) ?? row);
    updated.defs = {...updated.defs,[name]:best.def};
    analyze(updated);
    return {program:updated, extracted:{name,calls:[...calls.keys()],removed:remove.size}};
  }

  const equal = (actual,expected) => Array.isArray(expected)
    ? Array.isArray(actual) && actual.length === expected.length && actual.every((v,i) => v === expected[i])
    : actual === expected;

  // Exact numeric comparisons. Each case overrides only top-level inputs.
  function verify(program, cases) {
    analyze(program);
    if (!Array.isArray(cases) || !cases.length || cases.length > 64)
      fail("CASES", "Il faut entre 1 et 64 tests");
    const results = cases.map((test,index) => {
      if (!record(test) || !record(test.inputs)) fail("CASE", "Test invalide", {index});
      const expected = checked(test.expected,{index});
      const edits = Object.entries(test.inputs).map(([id,value]) => {
        if (String(Number(id)) !== id || !validId(Number(id))) fail("ID","Identifiant invalide",{index});
        return {id:Number(id),was:"input",op:"input",args:[value]};
      });
      const instance = edits.length ? patch(program,edits) : program;
      const actual = run(instance);
      return {pass:equal(actual,expected),expected,actual};
    });
    return {pass:results.every(r => r.pass),results};
  }

  // Bounded enumerative synthesis. Keep all shortest matches because two
  // different instructions can agree on the supplied examples.
  function synthesize(cases, maxDepth = 5) {
    if (!Number.isInteger(maxDepth) || maxDepth < 1 || maxDepth > 5)
      fail("DEPTH","Profondeur de recherche entre 1 et 5");
    if (!Array.isArray(cases) || !cases.length || cases.length > 16)
      fail("CASES","Il faut entre 1 et 16 exemples");
    const inputs = cases.map((test,index) => {
      const input = test?.inputs?.[0];
      if (!record(test?.inputs) || Object.keys(test.inputs).length !== 1 ||
          !Array.isArray(input) || input.length > 128 ||
          (Array.isArray(test.expected) && test.expected.length > 128))
        fail("CASE","Une liste en entrée 0 et 128 éléments maximum par liste",{index});
      checked(test.expected,{index});
      return checked(input,{index});
    });
    const unary = Object.keys(ops).filter(op => ops[op][0].length === 1);
    const matches = [];
    let tried = 0;
    function search(values,path,remaining) {
      for (const op of unary) {
        if (remaining > 1 && ops[op][1] !== "list") continue;
        const next = [...path,op];
        if (remaining === 1) tried++;
        let results;
        try {
          results = values.map(v => checked(ops[op][2](v)));
        } catch (e) {
          if (e.code === "NON_FINITE") continue;
          throw e;
        }
        if (remaining > 1) search(results,next,remaining-1);
        else if (results.every((v,i) => equal(v,cases[i].expected))) matches.push(next);
      }
    }
    for (let depth=1; depth<=maxDepth && !matches.length; depth++) search(inputs,[],depth);
    if (!matches.length) fail("NO_MATCH","Aucune suite compatible à cette profondeur",{maxDepth,tried});
    const nodes = [[0,"input",copy(inputs[0])], ...matches[0].map((op,i) => [i+1,op,i])];
    return {program:{nodes,out:nodes.length-1},tried,matchCount:matches.length,matches:matches.slice(0,16)};
  }

  // Exhaust finite domains only. Compare the candidate with the reference VM
  // on every list over an explicit alphabet, shortest inputs first.
  function audit(program,reference,domain,backend="js") {
    if (!["js","wasm"].includes(backend)) fail("BACKEND","audit accepte js ou wasm");
    const {id,values,maxLength} = domain ?? {};
    if (!validId(id) || !Array.isArray(values) || !values.length || values.length>16 ||
        !Number.isInteger(maxLength) || maxLength<0 || maxLength>8)
      fail("DOMAIN","Indiquez id, values (1 à 16 nombres) et maxLength (0 à 8)");
    checked(values);
    if (new Set(values).size !== values.length) fail("DOMAIN","Valeurs répétées");
    const total = Array.from({length:maxLength+1},(_,i) => values.length**i).reduce((a,b)=>a+b);
    if (total>4096) fail("DOMAIN_LIMIT","Maximum 4096 listes à comparer");
    const [candidate,spec] = [program,reference].map(p => {
      const plan = compile(p);
      const slot = plan.find(n => n.id === id);
      if (slot?.op !== "input" || slot.type !== "list") fail("DOMAIN","Entrée de liste absente",{id});
      const weight = plan.reduce((s,n) => s+(n.op==="input" && n.type==="list" ? n.args[0].length : 0),0);
      if (total*(weight+plan.length) > 500000) fail("DOMAIN_LIMIT","Réduisez le domaine");
      const clone = structuredClone(p);
      return {clone,row:clone.nodes.find(row => row[0]===id)};
    });
    let tested = 0;
    for (let len=0;len<=maxLength;len++) {
      for (let i=0;i<values.length**len;i++) {
        const input = Array.from({length:len},(_,j) => values[Math.floor(i/values.length**j)%values.length]);
        candidate.row[2] = spec.row[2] = input;
        const expected = run(spec.clone), actual = run(candidate.clone,backend);
        tested++;
        if (!equal(actual,expected)) return {pass:false,tested,total,counterexample:{input,expected,actual}};
      }
    }
    return {pass:true,tested,total};
  }

  function inspectProgram(program,allowFiles) {
    const {table}=lang.prepare(program,false);
    const reads=new Set(),writes=new Set(),appends=new Set();
    function walk(node) {
      if (!Array.isArray(node)) return;
      if (node[0]==="new" && node[3].startsWith("read_")) reads.add(node[2]);
      if (node[0]==="write") (node[4]?appends:writes).add(node[1]);
      node.forEach(walk);
    }
    for (const fn of table.values()) walk(fn.body);
    const effects={reads:[...reads],writes:[...writes],appends:[...appends]};
    if(allowFiles!==undefined) {
      if(!record(allowFiles) || Object.entries(allowFiles).some(([k,v])=>
        !Object.hasOwn(effects,k) || !Array.isArray(v) || !v.every(p=>typeof p==="string")))
        fail("ALLOW_FILES","Listes de chemins attendues pour reads, writes et appends");
      for(const [operation,paths] of Object.entries(effects)) {
        const allowed=new Set(allowFiles[operation]??[]);
        for(const path of paths) if(!allowed.has(path))
          fail("FILE_DENIED","Accès au fichier non autorisé",{operation,path,effects});
      }
    }
    return {type:"i64",functions:[...table.keys()],effects};
  }
  function verifyProgram(program,cases,allowFiles) {
    const {effects}=inspectProgram(program,allowFiles);
    if(!Array.isArray(cases)||!cases.length||cases.length>64) fail("CASES","Il faut entre 1 et 64 tests");
    const results=cases.map((test,index)=>{
      const expected=test?.expected;
      if(!record(expected)||!Object.keys(expected).length ||
        Object.keys(expected).some(k=>!["stdout","exitCode","value","files","error"].includes(k)))
        fail("CASE","Résultat attendu invalide",{index});
      const response=request({action:"run",program,args:test.args,files:test.files});
      const actual=response.ok ? {stdout:response.stdout,exitCode:response.exitCode,value:response.value,
        files:response.files??{}} : {error:response.error.code,exitCode:response.error.exitCode};
      const mismatch=Object.keys(expected).filter(k=>{
        if (k==="files" && record(expected.files) && actual.files)
          return Object.keys(expected.files).length!==Object.keys(actual.files).length ||
            Object.keys(expected.files).some(p=>!Object.hasOwn(actual.files,p) ||
              JSON.stringify(expected.files[p])!==JSON.stringify(actual.files[p]));
        return actual[k]!==expected[k];
      });
      return {pass:!mismatch.length,index,mismatch,actual,...(mismatch.length?{expected}:{}),
        ...(!response.ok?{diagnostic:response.error}:{})};
    });
    return {pass:results.every(r=>r.pass),results,effects};
  }
  function checkedBuild({program,cases,targets=["windows-x64","linux-x64"],optimize=true,allowFiles}) {
    if(!Array.isArray(targets) || !targets.length || targets.length>2 ||
        new Set(targets).size!==targets.length || targets.some(t=>!["windows-x64","linux-x64"].includes(t)))
      fail("TARGET","Cibles attendues : windows-x64, linux-x64");
    if(typeof optimize!=="boolean") fail("OPTIMIZE","Booléen attendu");
    const checks=verifyProgram(program,cases,allowFiles);
    return {...checks,artifacts:checks.pass?targets.map(t=>exe.compile(program,optimize,t)):[]};
  }
  const {repair,select}=agents({lang,compact,pack,verify:verifyProgram,fail,record,exe});
  function request(message) {
    try {
      const {action,program,edits,name,cases} = message ?? {};
      switch (action) {
        case "describe": return {ok:true,...describe()};
        case "guide": return {ok:true,guide:lang.brief(message.task===undefined?"full":message.task,
          message.task===undefined,message.terse===true)};
        case "parse": return {ok:true,program:lang.parse(program)};
        case "compact": return {ok:true,...compact(program)};
        case "pack": return {ok:true,...pack(program)};
        case "repair": return {ok:true,...repair(message)};
        case "select": return {ok:true,...select(message)};
        case "compile": return {ok:true,...checkedBuild(message)};
        case "emitExe": return {ok:true,...exe.compile(program,message.optimize,message.target)};
        case "check": {
          if (structured(program)) return {ok:true,...inspectProgram(program,message.allowFiles)};
          const plan = compile(program);
          return {ok:true,type:plan.at(-1).type,steps:plan.length};
        }
        case "run": return {ok:true,...execute(program,message.backend,message.args,message.files)};
        case "emitC": return {ok:true,...native.emit(compile(program))};
        case "emitX64": return {ok:true,...x64.emit(native.lower(compile(program)),message.variant)};
        case "tune": return {ok:true,...optimize(program,"refresh")};
        case "audit": return {ok:true,...audit(program,message.reference,message.domain,message.backend)};
        case "trace": return {ok:true,trace:[...steps(program)]};
        case "patch": return {ok:true,program:patch(program,edits)};
        case "factor": return {ok:true,...factor(program,name)};
        case "verify": return {ok:true,...(structured(program)?verifyProgram(program,cases):verify(program,cases))};
        case "synthesize": return {ok:true,...synthesize(cases,message.maxDepth)};
        default: fail("ACTION", "Action inconnue");
      }
    } catch (e) {
      return {ok:false,error:{code:"INVALID",...e,message:e.message}};
    }
  }

  return {describe,compile,steps,run,execute,patch,factor,verify,synthesize,audit,select,request};
})();
if (typeof module !== "undefined") module.exports = NOA;
