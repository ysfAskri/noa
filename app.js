"use strict";
const $ = id => document.getElementById(id);
const examples = /*EXAMPLES*/;
const training = /*TRAINING*/;
const names = {
  input:["Entrée","↳"],even:["Pairs","2n"],odd:["Impairs","≠"],square:["Carrés","x²"],
  sum:["Somme","Σ"],count:["Effectif","#"],mul:["Produit","×"],sub:["Différence","−"],
  add:["Addition","+"],div:["Quotient","÷"],sort:["Tri","↑"]
};
let plan = [], trace = [], vm, index = 0, dirty = false, failed = false, previous, response;
const parse = () => JSON.parse($("src").value);
const replaceOK = () => !dirty || confirm("Remplacer le programme modifié ?");
const note = message => $("note").textContent = message;
function format(program) {
  // Keep each instruction on one line even with nested definitions.
  const text = JSON.stringify(program,null,2);
  return text.replace(/\[\s*\d+,\s*"[A-Za-z0-9_]+"(?:,\s*(?:\[[^\[\]]*\]|[-+\deE.]+))*\s*\]/g,
    row => JSON.stringify(JSON.parse(row)));
}

function draw() {
  const levels = [], pos = new Map(), g = $("graph");
  const visible = plan.filter(n => typeof n.id === "number");
  const values = new Map(trace.map(r => [r.id,r.value]));
  const current = trace.at(-1)?.id;
  for (const n of visible) (levels[n.depth] ??= []).push(n);
  const w = Math.max(g.parentElement.clientWidth,levels.length*218);
  const h = Math.max(188,...levels.map(a => a.length*126+28));
  g.style.width = w+"px";
  g.style.height = h+"px";
  levels.forEach((a,i) => a.forEach((n,j) =>
    pos.set(n.id,[(i+.5)*w/levels.length-87,h/2+(j-(a.length-1)/2)*126-53])));
  let wires = "", cards = "";
  visible.forEach(({id,op,args,type},i) => {
    const [x,y] = pos.get(id), v = values.get(id), done = values.has(id), last = i === visible.length-1;
    const inside = String(current).startsWith(id+"/");
    if (op !== "input") args.forEach((ref,k) => {
      const [a,b] = pos.get(ref), u = a+174, t = b+53, z = y+53+(k-(args.length-1)/2)*10, m = (x+u)/2;
      wires += '<path d="M'+u+' '+t+' C'+m+' '+t+' '+m+' '+z+' '+x+' '+z+'" stroke="'+
        (done||inside?"#856be6":"#bec5da")+'" fill="none" stroke-width="2"/><circle cx="'+x+'" cy="'+z+'" r="4" fill="#8064de"/>';
    });
    let bars = "";
    if (Array.isArray(v)) {
      const max = Math.max(1,...v.map(Math.abs));
      bars = v.slice(0,20).map(n => '<i style="height:'+Math.max(2,Math.abs(n)/max*21)+'px"></i>').join("");
    }
    // op is a validated ASCII identifier. All values and IDs are numeric.
    const [title,icon] = names[op] ?? [op,"ƒ"];
    cards += '<div class="node '+(done ? last?"last":"done" : inside?"active":"")+'" style="left:'+x+'px;top:'+y+'px">'+
      '<div class="row"><span class="icon">'+icon+'</span><strong title="'+title+'">'+title+'</strong><span class="grow"></span><code>#'+id+'</code></div>'+
      '<div class="val">'+(done?JSON.stringify(v):inside?"#"+current:"…")+'</div>'+
      (bars?'<div class="bars">'+bars+'</div>':'<code>'+(last?"Sortie · ":"")+type+'</code>')+'</div>';
  });
  g.innerHTML = '<svg class="wires" width="'+w+'" height="'+h+'">'+wires+'</svg>'+cards;
  $("trace").innerHTML = trace.map(({id,op,value},i) =>
    '<div class="row '+(i===plan.length-1?"result":typeof id==="string"?"inner":"")+'">'+
    '<span class="muted mono">#'+id+'</span><b>'+op+'</b><span class="grow"></span><code>'+JSON.stringify(value)+'</code></div>').join("");
  $("trace").scrollTop = $("trace").scrollHeight;
  $("count").textContent = "· "+visible.length+" nœud"+(visible.length===1?"":"s");
  $("progress").textContent = trace.length+" / "+plan.length;
  $("status").textContent = failed?"Erreur":!trace.length?"Prêt":trace.length===plan.length?"✓ Terminé":"En pause";
  $("status").style.color = failed?"#ac2032":"";
  $("save").disabled = !plan.length;
  $("factor").disabled = !plan.length;
  $("wasmRun").disabled = !plan.length;
}

function fail(e) {
  failed = true;
  $("error").textContent = [e.code,e.scope,e.id!=null?"#"+e.id:null,e.message].filter(Boolean).join(" · ");
  draw();
}
function prepare() {
  if (!$("machine").hidden) renderMachine();
  trace = []; plan = []; failed = false;
  $("error").textContent = $("stats").textContent = $("speed").textContent = "";
  try {
    const p = parse();
    plan = NOA.compile(p);
    vm = NOA.steps(p);
    const defs = Object.keys(p.defs ?? {}).length;
    $("stats").textContent = defs ? defs+" opération"+(defs>1?"s":"")+" dans defs" : "JSON · Ctrl + Entrée";
    draw();
  } catch (e) { fail(e); }
}
function execute(single=false) {
  if (failed || trace.length===plan.length) prepare();
  if (failed) return;
  if (single) $("tracePanel").open = true;
  try {
    do { trace.push(vm.next().value); } while (!single && trace.length<plan.length);
    draw();
  } catch (e) { fail(e); }
}
function edited() {
  dirty = true;
  $("example").selectedIndex = examples.length;
  $("apply").hidden = true;
  $("saveC").hidden = true;
  $("reply").textContent = "";
  note("");
  prepare();
}
function replace(program) {
  if (!replaceOK()) return false;
  previous = $("src").value;
  $("undo").hidden = false;
  $("src").value = format(program);
  edited();
  execute();
  return true;
}
function loadExample(i) {
  index = i; dirty = false;
  $("example").selectedIndex = i;
  $("undo").hidden = $("apply").hidden = true;
  $("saveC").hidden = true;
  $("reply").textContent = "";
  $("src").value = format(examples[i]);
  note("");
  prepare(); execute();
}
$("undo").onclick = () => {
  if (!replaceOK()) return;
  $("src").value = previous;
  $("undo").hidden = true;
  edited(); execute();
};
$("src").oninput = edited;
$("src").onkeydown = e => {
  if ((e.ctrlKey || e.metaKey) && e.key==="Enter") { e.preventDefault(); execute(); }
};
$("run").onclick = () => execute();
$("wasmRun").onclick = () => {
  execute();
  if (failed) return;
  try {
    const result = NOA.execute(parse(),"wasm");
    if (JSON.stringify(result.value) !== JSON.stringify(trace.at(-1).value))
      throw Error("Les moteurs ont renvoyé des résultats différents.");
    $("speed").textContent = result.kernels ?
      "Même résultat · "+result.kernels+" boucle(s) Wasm" : "Calcul exécuté en JavaScript";
  } catch (e) { fail(e); }
};
$("step").onclick = () => execute(true);
$("reset").onclick = prepare;
$("example").onchange = e => {
  if (replaceOK()) loadExample(e.target.selectedIndex);
  else e.target.selectedIndex = examples.length;
};
$("restore").onclick = () => { if (replaceOK()) loadExample(index); };
function download(text,name,type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text],{type}));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),2000);
}
$("save").onclick = () => download($("src").value,"programme.noa.json","application/json");
$("saveC").onclick = () => download(response.source,"generated.h","text/plain");
$("openFile").onclick = () => $("file").click();
$("file").onchange = async e => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  try {
    const program = JSON.parse(await f.text());
    NOA.compile(program);
    replace(program);
  } catch (err) { note(err.message); }
};
$("factor").onclick = () => {
  try {
    const p = parse();
    let name = "motif", i = 1;
    while (Object.hasOwn(p.defs ?? {},name)) name = "motif"+i++;
    const result = NOA.factor(p,name);
    if (!result.extracted) return note("Aucun motif répété. Essayez l’exemple « Calcul répété ».");
    if (replace(result.program)) $("tracePanel").open = true;
  } catch (err) { note(err.message); }
};

function renderMachine() {
  $("saveDLL").disabled = true;
  $("meta").textContent = $("targetNote").textContent = "";
  try {
    const program = parse();
    const base = NOA.request({action:"emitX64",program});
    if (!base.ok) throw Error(base.error.message);
    const titles = {scalar:"Scalaire",unroll4:"Déroulage ×4",mask:"Sans branche",avx2:"AVX2 · 16 voies",length:"Longueur directe"};
    const selected = $("variant").value;
    $("variant").replaceChildren(...base.available.map(v => new Option(titles[v],v)));
    if (base.available.includes(selected)) $("variant").value = selected;
    const variant = $("variant").value;
    const result = NOA.request({action:"emitX64",variant,program});
    if (!result.ok) throw Error(result.error.message);
    const bytes = Uint8Array.from(atob(result.dllBase64),s => s.charCodeAt(0));
    const code = bytes.slice(512,512+result.codeBytes);
    const hex = (n,width=2) => n.toString(16).padStart(width,"0").toUpperCase();
    const lines = [];
    for (let i=0;i<code.length;i+=8)
      lines.push(hex(i,4)+"   "+Array.from(code.slice(i,i+8),n=>hex(n)).join(" "));
    $("meta").textContent = code.length+" octets de code";
    $("binary").textContent = lines.join("\n");
    $("targetNote").textContent = variant==="avx2" ? "Cette DLL exige un processeur compatible AVX2." :
      "Fonction noa_run · Entrée int16[] · Sortie int64";
    $("saveDLL").onclick = () => download(bytes,"noa-"+variant+".dll","application/octet-stream");
    $("saveDLL").disabled = false;
  } catch (e) {
    $("binary").textContent = e.message;
    $("targetNote").textContent = "Essayez le programme « Carrés pairs ».";
  }
}
$("variant").onchange = renderMachine;
function tab(selected) {
  for (const id of ["learn","machine","agent"]) {
    $(id).hidden = id !== selected;
    $(id+"Tab").setAttribute("aria-pressed",String(id === selected));
  }
  if (selected === "machine") renderMachine();
  note("");
}
$("learnTab").onclick = () => tab("learn");
$("agentTab").onclick = () => tab("agent");
$("machineTab").onclick = () => tab("machine");

function invalidate() {
  $("suggestions").replaceChildren();
  $("add").disabled = $("examples").children.length >= 17;
  note("");
}
function addCase({inputs,expected}) {
  const row = document.createElement("div");
  row.className = "row case";
  row.innerHTML = '<input aria-label="Liste d’entrée"><span>→</span><input aria-label="Résultat attendu"><button class="text" aria-label="Supprimer cet exemple">×</button>';
  row.children[0].value = JSON.stringify(inputs[0]);
  row.children[2].value = JSON.stringify(expected);
  row.lastChild.onclick = () => { row.remove(); invalidate(); };
  $("examples").append(row);
  invalidate();
}
function readCases() {
  return [...document.querySelectorAll(".case")].map(row => ({
    inputs:{0:JSON.parse(row.children[0].value)}, expected:JSON.parse(row.children[2].value)
  }));
}
function discover(load) {
  invalidate();
  try {
    const cases = readCases();
    const {matches,matchCount,tried} = NOA.synthesize(cases);
    const box = $("suggestions");
    box.textContent = tried+" suites testées · "+matchCount+(matchCount>1?" solutions minimales":" solution minimale");
    box.append(document.createElement("br"));
    matches.forEach((ops,i) => {
      const button = document.createElement("button");
      button.textContent = ops.join(" → ");
      button.setAttribute("aria-pressed",String(false));
      button.onclick = () => {
        const nodes = [[0,"input",cases[0].inputs[0]],...ops.map((op,i) => [i+1,op,i])];
        if (!replace({nodes,out:ops.length})) return;
        for (const other of box.querySelectorAll("button"))
          other.setAttribute("aria-pressed",String(button === other));
      };
      box.append(button);
      if (load && i === 0) button.click();
    });
  } catch (e) { note(e.message); }
}
$("examples").oninput = invalidate;
$("add").onclick = () => addCase({inputs:{0:[]},expected:0});
$("find").onclick = () => discover(true);
const presets = {
  check:{}, run:{backend:"wasm"}, describe:{}, trace:{}, emitX64:{variant:"scalar"}, emitC:{},
  patch:{edits:[{id:1,was:"even",op:"odd",args:[0]}]},
  factor:{name:"evenEnergy"}, verify:{cases:training}, synthesize:{cases:training},
  audit:{reference:examples[0],domain:{id:0,values:[-2,-1,0,1,2],maxLength:4},backend:"wasm"}
};
for (const name of Object.keys(presets)) $("action").add(new Option(name,name));
$("action").onchange = () => {
  const action = $("action").value;
  $("req").value = JSON.stringify({action,...presets[action]},null,2);
  $("apply").hidden = $("saveC").hidden = true;
  $("reply").textContent = "";
};
$("req").oninput = () => { $("apply").hidden = $("saveC").hidden = true; $("reply").textContent = ""; };
$("send").onclick = () => {
  try {
    const req = JSON.parse($("req").value);
    if (!["synthesize","describe"].includes(req.action) && !Object.hasOwn(req,"program")) req.program = parse();
    response = NOA.request(req);
  } catch (e) { response = {ok:false,error:{code:"JSON",message:e.message}}; }
  $("reply").textContent = JSON.stringify(response,null,2);
  $("apply").hidden = !response.ok || !response.program;
  $("saveC").hidden = !response.ok || !response.source;
};
$("apply").onclick = () => replace(response.program);
window.onresize = draw;
training.forEach(addCase);
$("action").onchange();
loadExample(0);
discover(false);
