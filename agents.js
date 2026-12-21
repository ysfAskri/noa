"use strict";
// Bounded, deterministic edits to the public syntax tree. The search never
// reads a desired value to construct a patch, or edits a path or test case.
function NOAAgents({lang,compact,pack,verify,fail,record,exe}) {
  const groups=[["add","sub","mul","div","mod"],["eq","ne","lt","le","gt","ge"],["and","or"]];
  const bin=groups.flat();
  function near(a,b) {
    if(typeof a!=="string" || a===b || Math.abs(a.length-b.length)>1) return false;
    if(a.length>b.length) [a,b]=[b,a];
    let i=0;
    while(i<a.length && a[i]===b[i]) i++;
    if(a.length!==b.length) return a.slice(i)===b.slice(i+1);
    return a.slice(i+1)===b.slice(i+1) ||
      (a[i]===b[i+1] && a[i+1]===b[i] && a.slice(i+2)===b.slice(i+2));
  }
  function* mutations(p,error) {
    const edits=(path,before,after,kind)=>({path,before,after,kind});
    function* name(id,path) {
      if(error?.unknown===id) for(const to of error.available)
        if(near(id,to)) yield edits(path,id,to,"name");
    }
    function* expr(x,path) {
      if(typeof x==="string") {yield* name(x,path);return;}
      if(!error && (Number.isSafeInteger(x) || (Array.isArray(x) && x[0]==="int" && /^-?\d{1,20}$/.test(x[1])))) {
        const n=BigInt(Array.isArray(x)?x[1]:x);
        for(const y of [n+1n,n-1n]) yield edits(path,x,["int",String(y)],"integer");
      }
      if(!Array.isArray(x)) return;
      const [op,a]=x;
      if(error && op===error.operator && x.length===3)
        for(const to of bin) if(near(op,to)) yield edits(path+"/0",op,to,"spelling");
      if(!error && bin.includes(op)) {
        for(const to of groups.find(g=>g.includes(op))) if(to!==op)
          yield edits(path+"/0",op,to,"operator");
      }
      if(op==="at" || op==="len") yield* name(a,path+"/1");
      if(op==="call" && error) for(const to of Object.keys(p.functions)) {
        if(!Object.hasOwn(p.functions,a) && near(a,to)) yield edits(path+"/1",a,to,"function");
      }
      if(["int","float","string","len"].includes(op)) return;
      const first=["call","arg","at"].includes(op)?2:1;
      for(let i=first;i<x.length;i++) yield* expr(x[i],path+"/"+i);
    }
    function* block(rows,base) {
      if(!Array.isArray(rows)) return;
      for(const [i,row] of rows.entries()) {
        if(!Array.isArray(row)) continue;
        const path=base+"/"+i,[op,a,b,c]=row;
        if(error && path!==error.pointer && !error.pointer?.startsWith(path+"/")) continue;
        if(error && op===error.instruction) {
          for(const to of ["let","set","put","print","return","if","for","while","break","continue"])
            if(near(op,to)) yield edits(path+"/0",op,to,"spelling");
        }
        if(["set","put","free","resize"].includes(op)) yield* name(a,path+"/1");
        if(op==="for") {
          if(!error && typeof c==="string") for(const sign of ["add","sub"])
            yield edits(path+"/3",c,[sign,c,1],"bound");
          yield* expr(b,path+"/2");yield* expr(c,path+"/3");yield* block(row[4],path+"/4");
        } else if(op==="if" || op==="while") {
          yield* expr(a,path+"/1");yield* block(b,path+"/2");yield* block(c,path+"/3");
        } else if(op==="array" && Array.isArray(b)) {
          for(let j=0;j<b.length;j++) yield* expr(b[j],path+"/2/"+j);
        } else {
          if(["let","set","alloc","alloc_f64","bytes","resize","put","write_file","append_file"].includes(op))
            yield* expr(b,path+"/2");
          if(op==="put") yield* expr(c,path+"/3");
          if(["print","return","do"].includes(op)) yield* expr(a,path+"/1");
          if(error && path===error.pointer && !error.unknown && !error.operator) {
            const j=op==="return"?1:op==="put"?3:["let","set"].includes(op)?2:0;
            if(j) yield edits(path+"/"+j,row[j],["i64",row[j]],"cast");
          }
        }
      }
    }
    for(const [id,f] of Object.entries(p.functions)) yield* block(f.body,"/functions/"+id+"/body");
  }
  function apply(tree,edit) {
    const copy=structuredClone(tree),keys=edit.path.slice(1).split("/");
    const last=keys.pop();
    let node=copy;
    for(const k of keys) {
      if(!Object.hasOwn(node,k)) throw Error("Chemin de correction invalide");
      node=node[k];
    }
    node[last]=edit.after;
    return copy;
  }
  const diagnostic=e=>({code:e.code??"INVALID",...e,message:e.message});
  function validate({cases,holdout,maxAttempts=48}) {
    if(!Number.isInteger(maxAttempts)||maxAttempts<1||maxAttempts>96)
      fail("ATTEMPTS","Entre 1 et 96 essais");
    for(const list of holdout===undefined?[cases]:[cases,holdout]) {
      if(!Array.isArray(list)||!list.length||list.length>16) fail("CASES","Entre 1 et 16 cas par série");
      for(const [index,t] of list.entries()) {
        const e=t?.expected;
        if(!record(e)||!Object.keys(e).length||Object.keys(e).some(k=>!["value","stdout","exitCode","files","error"].includes(k))
            || (e.error!==undefined && !["DIV_ZERO","RECURSION","OUTPUT","BOUNDS","MEMORY","FLOAT","FREED","FILE","NUMBER","DOMAIN"].includes(e.error)))
          fail("CASE","Résultat attendu invalide",{index});
        if(t.args!==undefined && !Array.isArray(t.args)) fail("ARGS","Liste d’arguments attendue",{index});
        if(t.files!==undefined && !record(t.files)) fail("FILES","Fichiers virtuels attendus",{index});
        if(("value" in e && (typeof e.value!=="string" || !/^-?\d{1,20}$/.test(e.value))) ||
           ("stdout" in e && typeof e.stdout!=="string") || ("files" in e && !record(e.files)) ||
           ("exitCode" in e && (!Number.isInteger(e.exitCode) || e.exitCode<0 || e.exitCode>4294967295)))
          fail("CASE","Valeur décimale en texte, sortie texte, fichiers ou code de sortie attendus",{index});
      }
    }
    return maxAttempts;
  }
  // An unexpected VM exception cannot stand in for a normal return of
  // the same numeric status. A negative test must name its expected error.
  function failedCase(result,list) {
    const r=result.results.find(x=>!x.pass || (x.diagnostic && !list[x.index].expected.error));
    if(!r || !r.pass) return r;
    return {...r,pass:false,mismatch:["error"],expected:list[r.index].expected};
  }
  function repair(job) {
    const maxAttempts=validate(job),{cases,allowFiles,holdout,program}=job;
    const edits=[];
    let attempts=0,source=program,tree,initial;
    const failure=(reason,extra={})=>({pass:false,changed:false,attempts,reason,initial,...extra});
    // Up to two unambiguous insertions at the parser's failure position.
    if(typeof source==="string") {
      while(true) {
        try { tree=lang.parse(source);break; }
        catch(e) {
          initial??=diagnostic(e);
          if(edits.length>=2 || attempts>=maxAttempts || ![";",")","]","}"].includes(e.expected))
            return failure("SYNTAX",{diagnostic:diagnostic(e)});
          edits.push({kind:"insert",offset:e.offset,after:e.expected});
          source=source.slice(0,e.offset)+e.expected+source.slice(e.offset);attempts++;
        }
      }
    } else tree=source;
    function evaluate(p) {
      try {
        const result=verify(p,cases,allowFiles);
        const failed=failedCase(result,cases);
        return failed?{failed}:{result};
      } catch(e) {
        if(e.code!=="COMPILE") throw e;
        return {error:diagnostic(e)};
      }
    }
    let trial=evaluate(tree);
    initial??=trial.failed??trial.error;
    // Fix one local static error first. Then try one behavioral edit.
    for(let stage=0;!trial.result && stage<2;stage++) {
      const wasStatic=!!trial.error;
      let advanced=false;
      for(const edit of mutations(tree,trial.error)) {
        if(attempts>=maxAttempts) return failure("BUDGET");
        attempts++;
        const candidate=apply(tree,edit),next=evaluate(candidate);
        if(next.result || (wasStatic && !next.error)) {
          tree=candidate;trial=next;edits.push(edit);advanced=true;break;
        }
      }
      if(!advanced || !wasStatic) break;
    }
    if(!trial.result) return failure("NO_MATCH");
    // A held-out failure vetoes this answer. Do not feed it into the search.
    const failed=holdout && failedCase(verify(tree,holdout,allowFiles),holdout);
    if(failed) return failure("HOLDOUT",{failed});
    let output=tree;
    try {
      const kernel=typeof source==="string" && source.trimStart().startsWith("#");
      output=(kernel?pack:compact)(tree).program;
    } catch { /* JSON-only identifiers remain representable in the tree. */ }
    return {pass:true,program:output,changed:!!edits.length,attempts,edits,initial,
      checked:cases.length,heldOut:holdout?.length??0,effects:trial.result.effects};
  }
  const median=xs=>[...xs].sort((a,b)=>a-b)[Math.floor(xs.length/2)];
  function timeVM(rows,tests) {
    for(const row of rows) {
      const plan=lang.prepare(row.program,false);
      row.run=()=>{ for(const {args,files} of tests) lang.runPrepared(plan,args,files); };
      row.run(); row.run();
      row.batch=1;
      do {
        const start=performance.now();
        for(let i=0;i<row.batch;i++) row.run();
        if(performance.now()-start>=2 || row.batch>=512) break;
        row.batch*=2;
      } while(true);
      row.samplesNs=[];
    }
    for(let r=0;r<7;r++) for(let i=0;i<rows.length;i++) {
      const row=rows[(r+i)%rows.length],start=performance.now();
      for(let j=0;j<row.batch;j++) row.run();
      const elapsed=performance.now()-start;
      row.samplesNs.push(Math.max(1,Math.round(elapsed*1e6/row.batch)));
    }
    for(const row of rows) {delete row.run;row.medianNs=median(row.samplesNs);}
  }
  function select(job,native) {
    validate(job);
    if(job.engine!==undefined && job.engine!==(native?.engine??"vm"))
      fail("ENGINE","La mesure native exige la commande locale select avec --native");
    const {candidates,cases,holdout,allowFiles,targets}=job;
    if(!Array.isArray(candidates)||candidates.length<2||candidates.length>8 ||
       candidates.some(c=>!record(c)||typeof c.name!=="string"||!c.name.trim()||c.name.length>64||!Object.hasOwn(c,"program")) ||
       new Set(candidates.map(c=>c.name)).size!==candidates.length)
      fail("CANDIDATES","De 2 à 8 candidats avec des noms distincts");
    if(job.repair!==undefined && typeof job.repair!=="boolean") fail("REPAIR","Booléen attendu");
    if(targets!==undefined && (!Array.isArray(targets)||!targets.length || targets.length>2 ||
       new Set(targets).size!==targets.length || targets.some(t=>!["windows-x64","linux-x64"].includes(t))))
      fail("TARGET","Cible invalide");
    const timed=cases.filter(t=>!Object.hasOwn(t.expected,"error"));
    if(!timed.length) fail("CASES","Il faut au moins un cas sans erreur attendue");
    const accepted=[],rejected=[];
    for(const {name,program} of candidates) {
      try {
        const row={name,program};
        if(job.repair) {
          const fix=repair({...job,program});
          if(!fix.pass) {rejected.push({name,reason:fix.reason,failed:fix.failed??fix.initial});continue;}
          row.program=fix.program;row.edits=fix.edits;row.attempts=fix.attempts;
        }
        let reason;
        for(const [key,list] of [["TEST",cases],["HOLDOUT",holdout]]) if(list) {
          const check=verify(row.program,list,allowFiles);
          const failed=failedCase(check,list);
          if(failed) {reason={name,reason:key,failed};break;}
          row.effects=check.effects;
        }
        if(reason) rejected.push(reason);
        else accepted.push(row);
      } catch(e) {rejected.push({name,reason:e.code??"INVALID",diagnostic:diagnostic(e)});}
    }
    const engine=native?native.engine:"vm";
    const meta={engine,unit:"ns per suite",rounds:7,timedCases:timed.length,checked:cases.length,heldOut:holdout?.length??0};
    if(native) {
      for(const row of accepted) {
        try {Object.assign(row,native.measure(row.program,cases,holdout??[]));}
        catch(e) {row.rejected=true;rejected.push({name:row.name,reason:e.code??"NATIVE",diagnostic:diagnostic(e)});}
      }
    } else timeVM(accepted,timed);
    const sorted=accepted.filter(r=>!r.rejected).sort((a,b)=>a.medianNs-b.medianNs);
    if(!sorted.length) return {pass:false,...meta,winner:null,ranking:[],rejected,artifacts:[]};
    const best=sorted[0];
    const ranking=sorted.map(({program,effects,...r})=>({...r,relative:r.medianNs/best.medianNs}));
    const artifacts=targets?targets.map(t=>exe.compile(best.program,true,t)):[];
    return {pass:true,...meta,winner:best.name,program:best.program,effects:best.effects,ranking,rejected,artifacts};
  }
  return {repair,select};
}
if(typeof module!=="undefined") module.exports=NOAAgents;
