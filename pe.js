"use strict";
// A small Windows x64 console linker for fixed, compiler-owned runtime imports.
// Code and constants use RIP-relative references, never process-specific VAs.
const NOAPE = (() => {
  const align=(n,k)=>Math.ceil(n/k)*k;
  class Bytes {
    constructor() { this.data=[]; }
    get size() { return this.data.length; }
    emit(...bytes) { for(const b of bytes) this.data.push(b&255); }
    u16(x) { this.emit(x,x>>>8); }
    u32(x) { this.u16(x); this.u16(x>>>16); }
    put(at,n) { for(let i=0;i<4;i++) this.data[at+i]=(n>>>(8*i))&255; }
    pad(k) { while(this.size%k) this.emit(0); }
    zeros(n) { while(n-->0) this.emit(0); }
    string(text) { for(const b of new TextEncoder().encode(text)) this.emit(b); this.emit(0); }
  }
  function link({code,labels,fixups,strings,frames,needsArgs,imports:runtime,benchmark}) {
    const text=4096,ro=align(text+code.size,4096);
    const constants=new Bytes(),data=new Bytes(),reloc=new Bytes(),symbols=new Map();
    for(const [name,offset] of labels) symbols.set(name,text+offset);
    for(const [name,bytes] of strings) {
      symbols.set(name,ro+constants.size);
      for(const b of bytes) constants.emit(b);
    }
    // RUNTIME_FUNCTION entries and matching UNWIND_INFO for our fixed
    // push-nonvolatile / sub rsp,frame prologues, in address order.
    constants.pad(4);
    const pdata=constants.size;
    constants.zeros(frames.length*12);
    frames.forEach(({start,end,frame,regs},i)=>{
      const p=pdata+12*i, n=regs.length;
      constants.put(p,text+start); constants.put(p+4,text+end);
      constants.put(p+8,ro+constants.size);
      constants.emit(1,n*2+7,n+2,0,n*2+7,1);
      constants.u16(frame/8);
      for(let j=n-1;j>=0;j--) constants.emit(2*j+2,regs[j]<<4);
      constants.pad(4);
    });
    const rw=align(ro+constants.size,4096);
    const imports=[["KERNEL32.dll",["ExitProcess","GetStdHandle","WriteFile"]]];
    if(benchmark) imports[0][1].push("QueryPerformanceFrequency","QueryPerformanceCounter");
    if (needsArgs) {
      imports[0][1].push("GetCommandLineW");
      imports.push(["SHELL32.dll",["CommandLineToArgvW"]]);
    }
    if(runtime.size) imports.push(["msvcrt.dll",[...runtime]]);
    const importSize=(imports.length+1)*20;
    data.zeros(importSize); data.pad(8);
    const iat=data.size;
    for(const [,names] of imports) data.zeros((names.length+1)*8);
    const iatSize=data.size-iat;
    let slot=iat;
    imports.forEach(([dll,names],i)=>{
      const entry=i*20;
      data.put(entry+12,rw+data.size); data.string(dll); data.pad(8);
      const lookup=data.size;
      data.zeros((names.length+1)*8);
      data.put(entry,rw+lookup); data.put(entry+16,rw+slot);
      names.forEach((name,j)=>{
        data.pad(2);
        symbols.set("api:"+name,rw+slot);
        data.put(lookup+j*8,rw+data.size); data.put(slot,rw+data.size);
        data.u16(0); data.string(name);
        slot+=8;
      });
      slot+=8;
    });
    data.pad(8);
    for(const name of ["stdout","argv","argc","depth"]) {
      symbols.set(name,rw+data.size); data.zeros(8);
    }
    for(const {at,target} of fixups) {
      if (!symbols.has(target)) throw Error("Unknown symbol "+target);
      code.put(at,symbols.get(target)-(text+at+4));
    }
    const base=align(rw+data.size,4096);
    reloc.u32(text); reloc.u32(12); reloc.u32(0);
    const sections=[[".text",text,code,0x60000020],[".rdata",ro,constants,0x40000040],
      [".data",rw,data,0xc0000040],[".reloc",base,reloc,0x42000040]];
    const file=new Uint8Array(1024+sections.reduce((s,x)=>s+align(x[2].size,512),0));
    const dv=new DataView(file.buffer),u16=(p,x)=>dv.setUint16(p,x,true),u32=(p,x)=>dv.setUint32(p,x,true);
    const ascii=(p,s)=>file.set(new TextEncoder().encode(s),p);
    ascii(0,"MZ");u32(0x3c,128);ascii(128,"PE");u16(132,0x8664);
    u16(134,4);u16(148,240);u16(150,0x22);
    const o=152;
    u16(o,0x20b);u32(o+4,align(code.size,512));u32(o+8,file.length-1024-align(code.size,512));
    u32(o+16,symbols.get("entry"));u32(o+20,text);dv.setBigUint64(o+24,0x140000000n,true);
    u32(o+32,4096);u32(o+36,512);u16(o+40,6);u16(o+48,6);
    u32(o+56,base+4096);u32(o+60,1024);u16(o+68,3);u16(o+70,0x160);
    u32(o+72,4194304);u32(o+80,65536);u32(o+88,1048576);u32(o+96,4096);u32(o+108,16);
    const directory=(i,rva,size)=>{u32(o+112+i*8,rva);u32(o+116+i*8,size);};
    directory(1,rw,importSize);directory(3,ro+pdata,frames.length*12);
    directory(5,base,12);directory(12,rw+iat,iatSize);
    let offset=1024;
    sections.forEach(([name,rva,body,flags],i)=>{
      const h=o+240+40*i, size=align(body.size,512);
      ascii(h,name);u32(h+8,body.size);u32(h+12,rva);u32(h+16,size);
      u32(h+20,offset);u32(h+36,flags);
      file.set(body.data,offset);offset+=size;
    });
    return file;
  }
  return {Bytes,link};
})();
if (typeof module!=="undefined") module.exports=NOAPE;
