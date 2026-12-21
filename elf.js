"use strict";
// Linux x86-64 static layout with optional dynamic glibc imports.
// All internal references are RIP-relative. The system loader fills the GOT.
const NOAElf = (() => {
  function link({code,labels,fixups,strings,imports,Bytes}) {
    const align=n=>Math.ceil(n/4096)*4096;
    const text=4096,ro=align(text+code.size);
    const data=new Bytes(),constants=new Bytes(),symbols=new Map();
    const q=(buffer,v)=>{buffer.u32(v);buffer.u32(0);};
    for (const [k,v] of labels) symbols.set(k,text+v);
    for (const [name,bytes] of strings) {
      symbols.set(name,ro+constants.size);
      for(const b of bytes) constants.emit(b);
    }
    const names=[...imports];
    const interp="/lib64/ld-linux-x86-64.so.2";
    const strtab=ro+constants.size;
    constants.string("");constants.string("libc.so.6");
    const offsets=names.map(name=>{
      const at=ro+constants.size-strtab;
      constants.string(name);return at;
    });
    const strsize=constants.size+ro-strtab;
    constants.pad(8);
    const symtab=ro+constants.size;
    constants.zeros(24);
    for (const offset of offsets) {
      constants.u32(offset);constants.emit(0x12,0,0,0);constants.zeros(16);
    }
    const hash=ro+constants.size;
    constants.u32(1);constants.u32(names.length+1);constants.u32(names.length?1:0);
    constants.u32(0);
    for(let i=1;i<=names.length;i++) constants.u32(i===names.length?0:i+1);
    constants.pad(8);
    const rela=ro+constants.size,rw=align(rela+24*names.length);
    names.forEach((name,i)=>{
      symbols.set("api:"+name,rw+data.size);
      q(constants,rw+data.size);
      constants.u32(6);constants.u32(i+1); // R_X86_64_GLOB_DAT
      q(constants,0);q(data,0);
    });
    for(const k of ["stdout","argc","argv","depth"]) {
      symbols.set(k,rw+data.size);q(data,0);
    }
    const dynamic=rw+data.size;
    const entries=[[1,1],[4,hash],[5,strtab],[6,symtab],[10,strsize],[11,24],
      [7,rela],[8,names.length*24],[9,24],[0x6ffffffb,0x08000000],[0,0]];
    for(const [tag,value] of entries) {q(data,tag);q(data,value);}
    for (const {at,target} of fixups) {
      if(!symbols.has(target)) throw Error("Unknown ELF symbol "+target);
      code.put(at,symbols.get(target)-text-at-4);
    }
    const file=new Uint8Array(rw+data.size);
    const v=new DataView(file.buffer),w=(p,n)=>v.setUint16(p,n,true),d=(p,n)=>v.setUint32(p,n,true);
    const u=(p,n)=>v.setBigUint64(p,BigInt(n),true);
    file.set([127,69,76,70,2,1,1]);
    w(16,3);w(18,62);d(20,1);u(24,symbols.get("linuxStart"));u(32,64);
    w(52,64);w(54,56);
    const segments=[
      [6,4,64,0,8],
      ...(names.length?[[3,4,768,interp.length+1,1]]:[]),
      [1,4,0,text,4096],[1,5,text,code.size,4096],
      [1,4,ro,constants.size,4096],[1,6,rw,data.size,4096],
      ...(names.length?[[2,6,dynamic,entries.length*16,8]]:[]),
      [0x6474e551,6,0,0,16]
    ];
    segments[0][3]=segments.length*56; w(56,segments.length);
    segments.forEach(([type,flags,start,size,alignment],i)=>{
      const p=64+i*56;
      d(p,type);d(p+4,flags);u(p+8,start);u(p+16,start);u(p+24,start);
      u(p+32,size);u(p+40,size);u(p+48,alignment);
    });
    if(names.length) file.set(new TextEncoder().encode(interp),768);
    file.set(code.data,text);file.set(constants.data,ro);file.set(data.data,rw);
    return file;
  }
  return {link};
})();
if(typeof module!=="undefined") module.exports=NOAElf;
