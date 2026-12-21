// The playground interprets locally. Native executables are only downloaded
// after an explicit click. They are never launched from the browser.
(() => {
  const sources=/*PROGRAMS*/;
  const inputs={energy:"4",fib:"10",gcd:"84 30",sort:"7 -2 4 0 1",fizzbuzz:""};
  const source=$("programSource"),sample=$("sample"),args=$("parameters");
  let filename,modified=false,previous="energy";
  function showStudio(live) {
    $("studio").hidden=!live;
    $("graphStudio").hidden=$("graphFiles").hidden=live;
    $("showStudio").setAttribute("aria-pressed",String(live));
    $("showGraphs").setAttribute("aria-pressed",String(!live));
    if (!live) draw();
  }
  $("showStudio").onclick=()=>showStudio(true);
  $("showGraphs").onclick=()=>showStudio(false);
  function stale() {
    $("preview").textContent=$("diagnostic").textContent=$("exitState").textContent="";
    $("runState").textContent="À exécuter";
  }
  function clearStats() {
    for(const id of ["before","after","optimizations","fileSize"]) $(id).textContent="";
    $("afterSize").style.width="0";
  }
  function report(error) {
    $("runState").textContent="Erreur";
    $("diagnostic").textContent=[error.code,error.message].filter(Boolean).join(" · ");
  }
  function compile() {
    const program=source.value;
    clearStats();
    const results=[false,true].map(optimize=>NOA.request({action:"emitExe",program,optimize}));
    const [base,opt]=results,chosen=results[Number($("optimize").checked)];
    if (!chosen.ok) {report(chosen.error);return;}
    if (base.ok && opt.ok) {
      $("before").textContent=base.codeBytes+" octets";
      $("after").textContent=opt.codeBytes+" octets";
      $("afterSize").style.width=Math.min(100,opt.codeBytes/base.codeBytes*100)+"%";
      const s=opt.stats;
      $("optimizations").textContent=s.registers+" affectations en registre · "+s.shortJumps+
        " sauts courts · "+s.inlined+" appel"+(s.inlined===1?" intégré":"s intégrés");
    }
    $("fileSize").textContent="EXE · "+chosen.fileBytes+" octets · "+(chosen.optimized?"O2":"O0");
    return chosen;
  }
  function preview() {
    stale();
    if (!compile()) return;
    const r=NOA.request({action:"run",program:source.value,args:args.value.trim().split(/\s+/).filter(Boolean)});
    if (!r.ok) return report(r.error);
    $("preview").textContent=r.stdout||"(aucune sortie)";
    $("runState").textContent="Terminé";
    $("exitState").textContent="Code de sortie "+r.exitCode;
  }
  function load(name,content,parameters) {
    filename=name;modified=false;source.value=content;
    $("sourceName").textContent=filename+".noa";
    args.value=parameters;preview();
  }
  const replaceOK=()=>!modified||confirm("Remplacer le programme modifié ?");
  sample.onchange=()=>{
    if (!replaceOK()) {sample.value=previous;return;}
    previous=sample.value;
    load(previous,sources[previous],inputs[previous]);
  };
  source.oninput=()=>{modified=true;stale();clearStats();};
  args.oninput=stale;
  $("optimize").onchange=preview;
  $("previewRun").onclick=preview;
  args.onkeydown=e=>{if(e.key==="Enter") preview();};
  source.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==="Enter"){e.preventDefault();preview();}};
  $("exportExe").onclick=()=>{
    const r=compile();
    if (r) download(Uint8Array.from(atob(r.exeBase64),c=>c.charCodeAt(0)),filename+".exe","application/octet-stream");
  };
  $("saveSource").onclick=()=>download(source.value,filename+".noa","text/plain");
  $("openSource").onclick=()=>$("sourceFile").click();
  $("sourceFile").onchange=async e=>{
    const f=e.target.files[0];e.target.value="";
    if (!f || !replaceOK()) return;
    if (f.size>1048576) return report({message:"Fichier trop volumineux"});
    const content=await f.text();
    previous=sample.value="";
    load(f.name.replace(/\.noa$/i,"").replace(/[^a-zA-Z0-9_-]/g,"_").slice(0,40)||"program",content,"");
  };
  load(previous,sources[previous],inputs[previous]);
})();
