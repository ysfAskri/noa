// The playground interprets locally. Native executables are only downloaded
// after an explicit click. They are never launched from the browser.
(() => {
  const sources=/*PROGRAMS*/;
  const inputs={mean:"",heap:"4",copy:"",energy:"4",fib:"10",gcd:"84 30",sort:"7 -2 4 0 1",fizzbuzz:""};
  const fixtures={mean:{"measures.txt":"12.5 14.75 16.25\n"},copy:{"input.bin":[0,128,255,42]}};
  const source=$("programSource"),sample=$("sample"),args=$("parameters");
  let filename,modified=false,previous="mean",json=false,saved=null,request=null,expanded=null;
  const extension=()=>json?".json":".noa";
  const target=$("target");
  function programValue() {
    if(!json) return source.value;
    try {return JSON.parse(source.value);}
    catch(e){report({code:"JSON",message:e.message});return null;}
  }
  function filesView(files,container,showValues) {
    container.replaceChildren();
    for (const [name,data] of Object.entries(files)) {
      const row=document.createElement("div"),button=document.createElement("button");
      row.className="row";button.className="text";
      button.textContent=name+" ↓";
      button.onclick=()=>download(typeof data==="string"?data:Uint8Array.from(data),name.split(/[\\/]/).pop(),"application/octet-stream");
      row.append(button);
      if(showValues) {
        const code=document.createElement("code");
        code.textContent=JSON.stringify(data).slice(0,100);
        row.append(code);
      }
      container.append(row);
    }
  }
  function showStudio(live) {
    $("lab").hidden=true;
    $("showLab").setAttribute("aria-pressed","false");
    $("studio").hidden=!live;
    $("graphStudio").hidden=$("graphFiles").hidden=live;
    $("showStudio").setAttribute("aria-pressed",String(live));
    $("showGraphs").setAttribute("aria-pressed",String(!live));
    if (!live) draw();
  }
  $("showStudio").onclick=()=>showStudio(true);
  $("showGraphs").onclick=()=>showStudio(false);
  $("showLab").onclick=()=>{
    $("studio").hidden=$("graphStudio").hidden=$("graphFiles").hidden=true;
    $("lab").hidden=false;
    for(const id of ["showStudio","showGraphs","showLab"]) $(id).setAttribute("aria-pressed",String(id==="showLab"));
  };
  function stale() {
    request=null;$("saveRequest").disabled=true;
    $("previewFiles").replaceChildren();
    $("preview").textContent=$("diagnostic").textContent=$("exitState").textContent="";
    $("runState").textContent="À exécuter";
  }
  function clearStats() {
    for(const id of ["before","after","optimizations","fileSize"]) $(id).textContent="";
    $("afterSize").style.width="0";
  }
  function report(error) {
    $("runState").textContent="Erreur";
    $("diagnostic").textContent=[error.code,error.message,json&&error.pointer].filter(Boolean).join(" · ");
  }
  function compile() {
    const program=programValue();
    if(program===null) return;
    clearStats();
    const results=[false,true].map(optimize=>NOA.request({action:"emitExe",program,optimize,target:target.value}));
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
    $("fileSize").textContent=chosen.format+" · "+chosen.fileBytes+" octets · "+(chosen.optimized?"O2":"O0");
    return chosen;
  }
  function preview() {
    stale();
    if (!compile()) return;
    let files;
    $("inputsDownload").replaceChildren();
    try {files=JSON.parse($("virtual").value||"{}");}
    catch(e){return report({code:"JSON",message:e.message});}
    const program=programValue(),params=args.value.trim().split(/\s+/).filter(Boolean);
    const r=NOA.request({action:"run",program,files,args:params});
    if (!r.ok) return report(r.error);
    filesView(files,$("inputsDownload"),false);filesView(r.files??{},$("previewFiles"),true);
    $("preview").textContent=r.stdout||"Retour de main · "+r.value;
    $("runState").textContent="Terminé";
    $("exitState").textContent="Code de sortie "+(target.value==="linux-x64"?r.exitCode&255:r.exitCode);
    const {effects}=NOA.request({action:"check",program});
    request={action:"compile",targets:[target.value],optimize:$("optimize").checked,
      allowFiles:effects,program:json||program.trimStart().startsWith("@")?program:NOA.request({action:"parse",program}).program,
      cases:[{args:params,files,expected:{stdout:r.stdout,exitCode:r.exitCode,files:r.files??{}}}]};
    $("saveRequest").disabled=false;
  }
  $("saveRequest").onclick=()=>{
    if(request) download(JSON.stringify(request,null,2),filename+"-agent.json","application/json");
  };
  function load(name,content,parameters,object=false) {
    expanded=null;$("shorten").textContent="Compacter @";source.wrap="off";
    saved=null;json=object;
    filename=name;modified=false;source.value=content;
    $("sourceName").textContent=filename+extension();
    $("sourceType").hidden=json;
    $("sourceType").textContent="Voir le JSON";
    $("virtual").value=JSON.stringify(fixtures[name]??{});
    $("filePanel").open=!!fixtures[name];
    args.value=parameters;preview();
  }
  const replaceOK=()=>!modified||confirm("Remplacer le programme modifié ?");
  document.addEventListener("noa-winner",e=>{
    if(!replaceOK()) return;
    previous=sample.value="";
    showStudio(true);
    load("winner",e.detail.program,e.detail.args);
  });
  $("shorten").onclick=()=>{
    if(expanded) {
      if(!replaceOK()) return;
      source.value=expanded.value;modified=expanded.modified;json=expanded.json;
      $("sourceType").hidden=expanded.hidden;$("sourceType").textContent=expanded.label;
      expanded=null;$("shorten").textContent="Compacter @";
    } else {
      const p=programValue();if(!p) return;
      const result=NOA.request({action:"compact",program:p});
      if(!result.ok) return report(result.error);
      expanded={value:source.value,json,modified,hidden:$("sourceType").hidden,label:$("sourceType").textContent};
      source.value=result.program;modified=false;json=false;
      $("sourceType").hidden=true;$("shorten").textContent="Restaurer le source";
    }
    source.wrap=expanded?"soft":"off";
    $("sourceName").textContent=filename+extension();preview();
  };
  $("sourceType").onclick=()=>{
    if(!json) {
      const parsed=NOA.request({action:"parse",program:source.value});
      if(!parsed.ok)return report(parsed.error);
      saved={text:source.value,modified};modified=false;
      source.value=JSON.stringify(parsed.program,null,2);json=true;
    } else {
      if(!replaceOK()) return;
      source.value=saved.text;modified=saved.modified;json=false;
    }
    $("sourceType").textContent=json?"Retour au source":"Voir le JSON";
    $("sourceName").textContent=filename+extension();preview();
  };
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
    if (r) download(Uint8Array.from(atob(r.exeBase64),c=>c.charCodeAt(0)),filename+(target.value==="linux-x64"?".elf":".exe"),"application/octet-stream");
  };
  target.onchange=()=>{
    $("exportExe").textContent=target.value==="linux-x64"?"Compiler en ELF ↓":"Compiler en .exe ↓";
    preview();
  };
  $("virtual").oninput=()=>{stale();$("inputsDownload").replaceChildren();};
  $("saveSource").onclick=()=>download(source.value,filename+extension(),"text/plain");
  $("openSource").onclick=()=>$("sourceFile").click();
  $("sourceFile").onchange=async e=>{
    const f=e.target.files[0];e.target.value="";
    if (!f || !replaceOK()) return;
    if (f.size>1048576) return report({message:"Fichier trop volumineux"});
    const content=await f.text();
    previous=sample.value="";
    load(f.name.replace(/\.(noa|json)$/i,"").replace(/[^a-zA-Z0-9_-]/g,"_").slice(0,40)||"program",content,"",/\.json$/i.test(f.name));
  };
  load(previous,sources[previous],inputs[previous]);
})();
