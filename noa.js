"use strict";
// NØA 0.1 — programme sérialisable, sans évaluation de code hôte.
const NOA = (() => {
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
      if (!b) throw Error("Division par zéro");
      return a/b;
    }]
  };
  function checked(x) {
    if (!(Array.isArray(x) ? x.every(Number.isFinite) : Number.isFinite(x)))
      throw Error("Nombre ou liste de nombres finis attendu");
    return x;
  }
  function compile(program) {
    const {nodes, out} = program ?? {};
    if (!Array.isArray(nodes) || !nodes.length || nodes.length > 64)
      throw Error("Il faut entre 1 et 64 nœuds");
    const graph = new Map(), plan = [], active = new Set();
    for (const row of nodes) {
      if (!Array.isArray(row)) throw Error("Nœud invalide");
      const [id, op, ...args] = row;
      if (!Number.isSafeInteger(id) || id<0 || graph.has(id)) throw Error("Identifiant invalide ou répété : "+id);
      if (typeof op !== "string" || !Object.hasOwn(ops,op)) throw Error("Opération inconnue au nœud "+id);
      if (args.length !== (op==="input" ? 1 : ops[op][0].length)) throw Error("Nombre d’arguments incorrect au nœud "+id);
      graph.set(id,{id,op,args});
    }
    function visit(id) {
      const n = graph.get(id);
      if (!n) throw Error("Référence absente : "+id);
      if (active.has(id)) throw Error("Cycle au nœud "+id);
      if (n.type) return n;
      active.add(id);
      const [types,result] = ops[n.op];
      if (n.op==="input") {
        const value = checked(n.args[0]);
        if (Array.isArray(value) && value.length>4096) throw Error("Maximum 4096 valeurs par liste");
        n.type = Array.isArray(value) ? "list" : "num";
        if (n.type==="list") n.args[0] = [...value];
        n.depth = 0;
      } else {
        const deps = n.args.map(visit);
        deps.forEach((d,i) => {
          if (d.type!==types[i]) throw Error("Nœud "+id+" · argument "+(i+1)+" : "+(types[i]==="num"?"nombre":"liste")+" attendu");
        });
        n.type=result;
        n.depth=1+Math.max(...deps.map(d=>d.depth));
      }
      active.delete(id);
      plan.push(n);
      return n;
    }
    visit(out);
    for (const id of graph.keys()) visit(id);
    if (plan.at(-1).id!==out) throw Error("Des nœuds ne contribuent pas à la sortie");
    return plan;
  }
  function* steps(program) {
    const values = new Map();
    for (const {id,op,args} of compile(program)) {
      const inputs = op==="input" ? args : args.map(ref=>values.get(ref));
      let value;
      try { value = checked(ops[op][2](...inputs)); }
      catch(e) { throw Error("Nœud "+id+" · "+e.message); }
      values.set(id,value);
      yield {id,op,value:Array.isArray(value)?[...value]:value};
    }
  }
  function run(program) { return [...steps(program)].at(-1).value; }
  return {compile,steps,run};
})();
if (typeof module !== "undefined") module.exports = NOA;
