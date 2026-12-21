"use strict";
const NOAExe = (() => {
  const language=typeof module!=="undefined"?require("./program"):NOAProgram;
  const pe=typeof module!=="undefined"?require("./pe"):NOAPE;
  const comparisons={eq:4,ne:5,lt:12,ge:13,le:14,gt:15};
  const A=0,C=1,D=2,T=10;
  function compile(source,optimize=true) {
    if (typeof optimize!=="boolean") throw Error("optimize doit être booléen");
    const {table,stats}=language.prepare(source,optimize);
    Object.assign(stats,{registers:0,immediates:0,shifts:0,fusedBranches:0,shortJumps:0});
    const code=new pe.Bytes(),labels=new Map(),fixups=[],strings=[],frames=[];
    const emit=(...xs)=>code.emit(...xs);
    const label=name=>labels.set(name,code.size);
    let next=0;
    const fresh=()=>"."+next++;
    function ref(target,...prefix) {
      emit(...prefix); fixups.push({at:code.size,target});code.u32(0);
    }
    const jump=name=>ref(name,0xe9), jcc=(cc,name)=>ref(name,0x0f,0x80+cc);
    const call=name=>ref(name,0xe8), api=name=>ref("api:"+name,0xff,0x15);
    function mov(dst,src) {
      if(dst===src) return;
      emit(0x48+(src>=8?4:0)+(dst>=8?1:0),0x89,0xc0+8*(src&7)+(dst&7));
    }
    function imm(r,n) {
      if (optimize && n>=0n && n<=4294967295n) {
        if (r>=8) emit(0x41);
        emit(0xb8+(r&7)); code.u32(Number(n));
      } else {
        emit(r>=8?0x49:0x48,0xb8+(r&7));
        code.u32(Number(BigInt.asUintN(32,n)));code.u32(Number(n>>32n));
      }
    }
    function stack(r,off,load) {
      const small=off<=127;
      emit(r>=8?0x4c:0x48,load?0x8b:0x89,(small?0x44:0x84)+8*(r&7),0x24);
      if (small) emit(off); else code.u32(off);
    }
    let current;
    function begin(name,regs=[]) {
      label(name);
      current={start:code.size,regs};
      for (const r of regs) emit(0x41,0x50+(r&7));
      emit(0x48,0x81,0xec);current.at=code.size;code.u32(0);
    }
    function end(need=48) {
      const {regs,at}=current;
      const used=8+regs.length*8;
      const frame=Math.ceil((need+used)/16)*16-used;
      if(frame>3584) throw Error("Cadre de pile trop grand");
      code.put(at,frame);
      emit(0x48,0x81,0xc4);code.u32(frame);
      for(const r of [...regs].reverse()) emit(0x41,0x58+(r&7));
      emit(0xc3);
      frames.push({...current,frame,end:code.size});
    }
    function die(status) { imm(C,BigInt(status));api("ExitProcess");emit(0x0f,0x0b); }
    let needsArgs=false,needsNumber=false,needsWrite=false;

    // Each function uses the Windows ABI. Keep the hottest locals in
    // callee-saved registers and reuse stack slots for expression lifetimes.
    function generate(fn) {
      const scores=fn.locals.map(()=>0);
      function score(x,w=1) {
        if(!Array.isArray(x)) return;
        if(x[0]==="get" || x[0]==="set") scores[x[1]]+=w;
        if(x[0]==="for") { scores[x[1]]+=8*w; scores[x[2]]+=4*w; }
        if(x[0]==="for" || x[0]==="while") w=Math.min(1000,w*5);
        for(const y of x) score(y,w);
      }
      score(fn.body);
      const hot=optimize?scores.map((_,i)=>i).filter(i=>scores[i]>0).sort((a,b)=>scores[b]-scores[a]).slice(0,4):[];
      const allocation=new Map(hot.map((id,i)=>[id,12+i]));
      stats.registers+=hot.length;
      begin("fn:"+fn.name,[...allocation.values()]);
      const epilogue=fresh();
      const load=(slot,r=A)=>allocation.has(slot)?mov(r,allocation.get(slot)):stack(r,40+slot*8,true);
      function store(slot,r=A) {
        const width=fn.locals[slot];
        if (width!==64) {
          if (width===32) emit(0x48,0x63,0xc0);
          else emit(0x48,0x0f,width===8?0xbe:0xbf,0xc0);
        }
        if(allocation.has(slot)) mov(allocation.get(slot),r);
        else stack(r,40+slot*8,false);
      }
      const base=slot=>40+(fn.locals.length+slot.base)*8;
      let top=40+(fn.locals.length+fn.cells)*8,high=top;
      function index(slot,x) {
        expr(x);
        emit(0x48,0x3d);code.u32(slot.length);
        const valid=fresh();jcc(2,valid);die(73);label(valid);
      }
      function push() { stack(A,top,false);top+=8;high=Math.max(high,top); }
      function pop(r) { top-=8;stack(r,top,true); }
      const params=[C,D,8,9];
      for(let i=0;i<fn.arity;i++) store(i,params[i]);
      ref("depth",0xff,0x05);                 // inc dword [rip+depth]
      ref("depth",0x8b,0x05);
      emit(0x3d);code.u32(256);
      const ok=fresh();jcc(6,ok);die(71);label(ok);
      function pair(x,y) {
        expr(x);
        if (optimize && typeof y==="bigint") imm(T,y);
        else if (optimize && y[0]==="get") load(y[1],T);
        else { push();expr(y);mov(T,A);pop(A); }
      }
      const small=n=>typeof n==="bigint" && n>=-2147483648n && n<=2147483647n;
      function opImm(group,n) {
        stats.immediates++;
        if (n>=-128n && n<=127n) emit(0x48,0x83,0xc0+group*8,Number(n));
        else { emit(0x48,0x81,0xc0+group*8);code.u32(Number(n)); }
      }
      function cmp(x,y) {
        if (optimize && small(y)) {expr(x);opImm(7,y);}
        else {pair(x,y);emit(0x4c,0x39,0xd0);}
      }
      function cond(x,no) {
        if (optimize && Object.hasOwn(comparisons,x[0])) {
          stats.fusedBranches++;
          // Signed x % 2 equals zero exactly when its low bit is clear.
          if ((x[0]==="eq" || x[0]==="ne") && x[2]===0n && x[1][0]==="mod" && x[1][2]===2n) {
            expr(x[1][1]);emit(0xa8,1);
          } else cmp(x[1],x[2]);
          jcc(comparisons[x[0]]^1,no);
        } else { expr(x);emit(0x48,0x85,0xc0);jcc(4,no); }
      }
      function expr(x) {
        if (typeof x==="bigint") return imm(A,x);
        const [op,a,b]=x;
        if (op==="get") return load(a);
        if (op==="at") {
          index(a,b);emit(0x48,0x8b,0x84,0xc4);code.u32(base(a));return;
        }
        if (op==="call") {
          for(const y of x.slice(2)) {expr(y);push();}
          for(let i=x.length-3;i>=0;i--) pop(params[i]);
          return call("fn:"+a);
        }
        if (op==="arg") {
          needsArgs=true;expr(b);mov(D,A);imm(C,BigInt(a+1));return call("arg");
        }
        if (op==="neg") {expr(a);return emit(0x48,0xf7,0xd8);}
        if (op==="not") {expr(a);return emit(0x48,0x85,0xc0,0x0f,0x94,0xc0,0x0f,0xb6,0xc0);}
        if (op==="and" || op==="or") {
          const done=fresh();
          expr(a);emit(0x48,0x85,0xc0);jcc(op==="and"?4:5,done);
          expr(b);label(done);return emit(0x48,0x85,0xc0,0x0f,0x95,0xc0,0x0f,0xb6,0xc0);
        }
        if (Object.hasOwn(comparisons,op)) {
          cmp(a,b);return emit(0x0f,0x90+comparisons[op],0xc0,0x0f,0xb6,0xc0);
        }
        if (optimize && small(b) && (op==="add" || op==="sub")) {
          expr(a);return opImm(op==="add"?0:5,b);
        }
        if (optimize && op==="mul" && typeof b==="bigint" && b>0n && (b&(b-1n))===0n) {
          expr(a);stats.shifts++;return emit(0x48,0xc1,0xe0,b.toString(2).length-1);
        }
        pair(a,b);
        if (op==="add") return emit(0x4c,0x01,0xd0);
        if (op==="sub") return emit(0x4c,0x29,0xd0);
        if (op==="mul") return emit(0x49,0x0f,0xaf,0xc2);
        // Handle zero and MIN/-1 explicitly instead of raising a CPU fault.
        const valid=fresh(),normal=fresh(),done=fresh();
        emit(0x4d,0x85,0xd2);jcc(5,valid);die(70);label(valid);
        emit(0x49,0x83,0xfa,255);jcc(5,normal);
        if (op==="mod") emit(0x31,0xc0); else emit(0x48,0xf7,0xd8);
        jump(done);label(normal);emit(0x48,0x99,0x49,0xf7,0xfa);
        if (op==="mod") mov(A,D);
        label(done);
      }
      function block(rows,stop,again) {
        for(const [op,a,b,c,d,e] of rows) {
          if (op==="set") { expr(b);store(a); }
          if (op==="array") b.forEach((v,i)=>{expr(v);stack(A,base(a)+i*8,false);});
          if (op==="put") {
            index(a,b);push();expr(c);pop(T);emit(0x4a,0x89,0x84,0xd4);code.u32(base(a));
          }
          if (op==="do") expr(a);
          if (op==="print") {
            needsNumber=needsWrite=true;expr(a);mov(C,A);call("number");
          }
          if (op==="text") {
            needsWrite=true;
            const key=fresh(),bytes=new TextEncoder().encode(a+"\r\n");
            strings.push([key,bytes]);ref(key,0x48,0x8d,0x0d);imm(D,BigInt(bytes.length));call("write");
          }
          if (op==="return") { expr(a);jump(epilogue); }
          if (op==="break") jump(stop);
          if (op==="continue") jump(again);
          if (op==="if") {
            const otherwise=fresh(),done=fresh();
            cond(a,otherwise);block(b,stop,again);
            if (c.length) jump(done);
            label(otherwise);block(c,stop,again);label(done);
          }
          if (op==="while") {
            const start=fresh(),done=fresh();
            label(start);cond(a,done);block(b,done,start);jump(start);label(done);
          }
          if (op==="for") {
            const start=fresh(),inc=fresh(),done=fresh();
            expr(c);store(a);expr(d);store(b);
            label(start);load(a);load(b,T);emit(0x4c,0x39,0xd0);jcc(13,done);
            block(e,done,inc);label(inc);
            load(a);emit(0x48,0xff,0xc0);store(a);
            jump(start);label(done);
          }
        }
      }
      block(fn.body);
      emit(0x31,0xc0);label(epilogue);ref("depth",0xff,0x0d);end(high);
    }
    for (const fn of table.values()) generate(fn);

    // Runtime available to generated programs: numeric arguments, decimal
    // conversion and line output. No CRT, dynamic code or external compiler.
    begin("entry");
    if (needsWrite) {
      imm(C,-11n);api("GetStdHandle");ref("stdout",0x48,0x89,0x05);
    }
    if (needsArgs) {
      api("GetCommandLineW");mov(C,A);ref("argc",0x48,0x8d,0x15);
      api("CommandLineToArgvW");ref("argv",0x48,0x89,0x05);
    }
    call("fn:main");mov(C,A);api("ExitProcess");emit(0x0f,0x0b);end();

    if (needsArgs) {
      begin("arg");
      ref("argc",0x3b,0x0d);jcc(3,"badArg"); // unsigned index >= argc
      ref("argv",0x48,0x8b,0x05);
      emit(0x48,0x85,0xc0);jcc(4,"badArg");
      emit(0x4c,0x8b,0x04,0xc8,0x45,0x31,0xc9,0x31,0xc0); // r8=argv[index], r9=sign
      emit(0x41,0x0f,0xb7,0x08,0x83,0xf9,45);jcc(5,"plus");
      emit(0x41,0xff,0xc1);jump("sign");
      label("plus");emit(0x83,0xf9,43);jcc(5,"digit");
      label("sign");emit(0x49,0x83,0xc0,2);
      label("digit");
      emit(0x41,0x0f,0xb7,0x08,0x83,0xe9,48,0x83,0xf9,9);jcc(7,"badArg");
      emit(0x48,0x6b,0xc0,10,0x48,0x01,0xc8,0x49,0x83,0xc0,2);
      emit(0x66,0x41,0x83,0x38,0);jcc(5,"digit");
      emit(0x45,0x85,0xc9);jcc(4,"argEnd");emit(0x48,0xf7,0xd8);jump("argEnd");
      label("badArg");mov(A,D);label("argEnd");end();
    }
    if (needsNumber) {
      begin("number");
      mov(A,C);mov(9,A);imm(T,10n);
      emit(0x4c,0x8d,0x5c,0x24,94,0x66,0x41,0xc7,0x03,13,10); // r11=end-2
      emit(0x48,0x85,0xc0);jcc(9,"abs");emit(0x48,0xf7,0xd8);
      label("abs");
      emit(0x31,0xd2,0x49,0xf7,0xf2,0x80,0xc2,48,0x49,0xff,0xcb,0x41,0x88,0x13);
      emit(0x48,0x85,0xc0);jcc(5,"abs");
      emit(0x4d,0x85,0xc9);jcc(9,"positive");
      emit(0x49,0xff,0xcb,0x41,0xc6,0x03,45);
      label("positive");mov(C,11);
      emit(0x48,0x8d,0x54,0x24,96,0x4c,0x29,0xda);
      call("write");end(96);
    }
    if (needsWrite) {
      begin("write");
      mov(8,D);mov(D,C);ref("stdout",0x48,0x8b,0x0d);
      emit(0x4c,0x8d,0x4c,0x24,40,0x48,0xc7,0x44,0x24,32,0,0,0,0);
      api("WriteFile");emit(0x85,0xc0);jcc(5,"written");die(72);label("written");end();
    }

    // Relax near branches whose target fits in a signed byte. Rebase all
    // code references and unwind ranges after compacting the instruction stream.
    if (optimize) {
      const small=[];
      for(const f of fixups) {
        const {at,target}=f, p=code.data[at-1],dest=labels.get(target);
        if (dest===undefined || !(p===0xe9 || (code.data[at-2]===0x0f && p>=0x80 && p<=0x8f))) continue;
        const start=at-(p===0xe9?1:2);
        const delta=dest-(at+4);
        if (delta>=-128 && delta<=127) small.push({f,start,op:p===0xe9?0xeb:p-16});
      }
      const offsets=new Map();
      let saved=0;
      for(const s of small) {
        saved+=s.f.at+4-s.start-2;
        offsets.set(s.f.at+4,saved);
      }
      const map=new Uint32Array(code.size+1);
      saved=0;
      for(let i=0;i<map.length;i++) {
        saved=offsets.get(i) ?? saved;
        map[i]=i-saved;
      }
      const compact=[],skip=new Set();
      let from=0;
      for(const s of small) {
        for(;from<s.start;from++) compact.push(code.data[from]);
        const delta=map[labels.get(s.f.target)]-compact.length-2;
        if (delta< -128 || delta>127) throw Error("Branch range");
        compact.push(s.op,delta&255);from=s.f.at+4;skip.add(s.f);
      }
      for(;from<code.size;from++) compact.push(code.data[from]);
      code.data=compact;
      for(const [k,v] of labels) labels.set(k,map[v]);
      for(const frame of frames) { frame.start=map[frame.start];frame.end=map[frame.end]; }
      const pending=fixups.filter(f=>!skip.has(f));
      fixups.length=0;
      for(const f of pending) fixups.push({at:map[f.at],target:f.target});
      stats.shortJumps=small.length;
    }
    const file=pe.link({code,labels,fixups,strings,frames,needsArgs});
    let raw="";
    for(let i=0;i<file.length;i+=16384) raw+=String.fromCharCode(...file.subarray(i,i+16384));
    return {target:"windows-x64",format:"PE32+",optimized:optimize,codeBytes:code.size,
      fileBytes:file.length,functions:[...table.keys()],stats,exeBase64:btoa(raw)};
  }
  return {compile};
})();
if (typeof module!=="undefined") module.exports=NOAExe;
