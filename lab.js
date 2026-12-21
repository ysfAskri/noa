"use strict";
(()=>{
  const sample=/*SELECT*/;
  const labels={loop:"Boucle",formula:"Formule",square:"Carré"};
  const results=$("labResults"),status=$("labStatus");
  const element=(tag,cls="",value="")=>{
    const el=document.createElement(tag);el.className=cls;el.textContent=value;return el;
  };
  let worker,timeout,answer,job;
  function cancel() {
    clearTimeout(timeout);worker?.terminate();worker=null;$("labRun").disabled=false;
  }
  function invalidate() {
    cancel();answer=job=null;
    results.replaceChildren();status.textContent="À tester";
    $("labWinner").hidden=$("labDetails").hidden=true;
  }
  function reset() {
    $("labCandidates").replaceChildren();
    for(const {name,program} of sample.candidates) {
      const row=element("div","codeBox"),label=element("label","",labels[name]),box=element("textarea");
      label.htmlFor=box.id="candidate-"+name;
      box.spellcheck=false;box.value=program;box.oninput=invalidate;
      row.append(label,box);$("labCandidates").append(row);
    }
    $("labCases").value='{\n  "cases": [\n    '+sample.cases.map(t=>JSON.stringify(t)).join(",\n    ")+
      '\n  ],\n  "holdout": [\n    '+sample.holdout.map(t=>JSON.stringify(t)).join(",\n    ")+"\n  ]\n}";
    $("labRepair").checked=true;
    compare();
  }
  function read() {
    try {
      const {cases,holdout}=JSON.parse($("labCases").value);
      const candidates=sample.candidates.map(({name})=>({name,program:$("candidate-"+name).value}));
      return {action:"select",repair:$("labRepair").checked,allowFiles:{},candidates,cases,holdout};
    } catch { status.textContent="JSON des tests invalide"; }
  }
  const time=ns=>new Intl.NumberFormat("fr-FR",{maximumFractionDigits:2}).format(ns/1000)+" µs";
  const symbols={sub:"−",add:"+",mul:"×",div:"/",mod:"%"};
  function render(r) {
    cancel();answer=r;
    $("labDetails").hidden=false;
    $("labResponse").textContent=JSON.stringify(r,null,2);
    if(!r.ok) {status.textContent=r.error.code+" · "+r.error.message;return;}
    status.textContent=r.pass?r.checked+" tests · "+r.heldOut+" en validation":"Aucun programme validé";
    const max=r.ranking.at(-1)?.medianNs;
    for(const [i,row] of r.ranking.entries()) {
      const box=element("div","rank"),head=element("div","row");
      head.append(element("strong","",(i+1)+" · "+labels[row.name]));
      if(row.edits?.length) head.append(element("span","edit","Corrigé"));
      head.append(element("span","grow"),element("strong","mono",time(row.medianNs)));
      const track=element("div","track"),bar=element("i");
      bar.style.width=(100*row.medianNs/max)+"%";track.append(bar);
      box.append(head,track);
      if(row.edits?.length) {
        const edits=row.edits.map(e=>e.kind==="insert"?"Ajout de "+e.after:
          (symbols[e.before]??JSON.stringify(e.before))+" → "+(symbols[e.after]??JSON.stringify(e.after)));
        box.append(element("span","muted","Correction "+edits.join(", ")+" · "+row.attempts+" essais"));
      } else box.append(element("span","muted",i===0?"Temps médian le plus court":"Durée "+row.relative.toFixed(1).replace(".",",")+" fois celle du premier"));
      results.append(box);
    }
    for(const row of r.rejected) {
      const box=element("div","rank reject");
      const f=row.failed,which=row.reason==="HOLDOUT"?"Validation":"Test";
      box.append(element("strong","",labels[row.name]+" · Écarté"));
      const details=f?.expected?.value!==undefined && f?.actual?.value!==undefined?
        which+" "+(f.index+1)+" · "+f.expected.value+" attendu, "+f.actual.value+" obtenu":
        row.diagnostic?.message??f?.message??row.reason;
      box.append(element("div","",details));results.append(box);
    }
    if(!r.pass) return;
    $("labWinner").hidden=false;$("labCode").textContent=r.program;
  }
  function compare() {
    invalidate();job=read();if(!job) return;
    status.textContent="Vérification et mesure…";$("labRun").disabled=true;
    const script=$("core").textContent+"\nself.onmessage=e=>self.postMessage(NOA.request(e.data));";
    const url=URL.createObjectURL(new Blob([script],{type:"text/javascript"}));
    try {
      const w=worker=new Worker(url);
      w.onmessage=e=>{if(worker===w)render(e.data);};
      w.onerror=()=>{if(worker===w){cancel();status.textContent="Mesure interrompue";}};
      w.postMessage(job);
      timeout=setTimeout(()=>{cancel();status.textContent="Limite de 15 secondes atteinte";},15000);
    } catch {cancel();status.textContent="Le navigateur bloque les workers locaux";}
    finally {URL.revokeObjectURL(url);}
  }
  $("labRepair").onchange=$("labCases").oninput=invalidate;
  $("labRun").onclick=compare;$("labReset").onclick=reset;
  $("labExport").onclick=()=>{const p=read();if(p)download(JSON.stringify(p,null,2),"select.json","application/json");};
  $("labOpen").onclick=()=>document.dispatchEvent(new CustomEvent("noa-winner",
    {detail:{program:answer.program,args:(job.cases.at(-1)?.args??[]).join(" ")}}));
  $("labSave").onclick=()=>download(answer.program,"winner.noa","text/plain");
  const snippets=[
    ["@fn f(a,b,c){sum(d,digits(a),d*d)}f(arg(0),arg(1),arg(2))","123"],
    ["@gcd(arg(0),arg(1))","84 30"],
    ["@fn f(a,b,c){sum(i*i)}f(arg(0),arg(1),arg(2))","5"]
  ];
  function showPack() {
    const r=NOA.request({action:"pack",program:$("packText").value});
    $("packValue").textContent=r.ok?r.program:r.error.message;
    $("packStats").textContent=r.ok?r.inputBytes+" → "+r.bytes+" octets UTF-8":"Source à corriger";
    $("packOpen").disabled=!r.ok;
  }
  $("packOpen").onclick=()=>document.dispatchEvent(new CustomEvent("noa-winner",
    {detail:{program:$("packValue").textContent,args:snippets[$("packExample").selectedIndex][1]}}));
  $("packText").oninput=showPack;
  $("packExample").onchange=()=>{
    $("packText").value=snippets[$("packExample").selectedIndex][0];
    showPack();
  };
  $("packExample").onchange();
  function showGuide() {
    const task=$("guideTask").value.trim();
    const result=NOA.request({action:"guide",terse:$("guideTerse").checked,task:$("guideAll").checked||!task?undefined:task});
    $("guideCode").textContent=result.ok?result.guide:result.error.message;
    $("guideSave").disabled=!result.ok;
  }
  $("guideTask").oninput=$("guideAll").onchange=$("guideTerse").onchange=showGuide;
  $("guideSave").onclick=()=>download($("guideCode").textContent,"guide-noa.txt","text/plain");
  showGuide();
  reset();
})();
