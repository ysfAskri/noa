"use strict";
// Windows x64 leaf functions. No assembler, linker, compiler or source text.
// RCX=input, RDX=length, R8D=repeat count, R9=index, R10/R11=scratch.
// No stack or nonvolatile registers. Every instruction is a fixed template.
const NOAX64 = (() => {
  function variants(spec) {
    return ["scalar","unroll4",...(spec.parity ? ["mask"] : []),
      ...(spec.square ? ["avx2"] : []),
      ...(spec.reduction === "count" && !spec.parity ? ["length"] : [])];
  }
  function encode(spec,variant) {
    if (!variants(spec).includes(variant))
      throw Object.assign(Error("Variante indisponible pour ce programme"),{code:"X64_VARIANT"});
    const bytes = [], labels = new Map(), fixups = [];
    const emit = (...octets) => bytes.push(...octets);
    const label = name => labels.set(name,bytes.length);
    function branch(condition,target) {
      emit(0x0f,condition);
      fixups.push([bytes.length,target]);
      emit(0,0,0,0);
    }
    const below=0x82, equal=0x84, different=0x85, above=0x87, atLeast=0x83;
    const count = spec.reduction === "count";
    const even = spec.parity === "even";
    function one(offset,skip,mask) {
      emit(0x4e,0x0f,0xbf,0x54,0x49,2*offset); // movsx r10,word [rcx+r9*2+disp8]
      if (spec.parity && !mask) {
        emit(0x41,0xf6,0xc2,1);               // test r10b,1
        branch(even ? different : equal,skip);
      }
      if (count && !mask) {
        emit(0x48,0xff,0xc0);                  // inc rax
      } else {
        if (mask && count) {
          emit(0x41,0x83,0xe2,1);             // r10d &= 1
          if (even) emit(0x41,0x83,0xf2,1);
        } else if (mask) {
          emit(0x4d,0x89,0xd3,0x41,0x83,0xe3,1); // r11 = r10 & 1
          if (even) emit(0x49,0xff,0xcb);      // dec r11
          else emit(0x49,0xf7,0xdb);           // neg r11
          emit(0x4d,0x21,0xda);                // and r10,r11
        }
        if (spec.square) emit(0x4d,0x0f,0xaf,0xd2);
        emit(0x4c,0x01,0xd0);                  // add rax,r10
      }
      label(skip);
    }

    // Ordinary calls execute exactly one pass. The second entry point lets
    // the tuner time many identical passes without timing a Python loop.
    emit(0x41,0xb8,1,0,0,0);                   // mov r8d,1
    const batch = bytes.length;
    emit(0x41,0x83,0xf8,1); branch(below,"invalid");
    emit(0x41,0x81,0xf8,0x40,0x42,0x0f,0); branch(above,"invalid"); // 1,000,000
    emit(0x48,0x81,0xfa,0,0x10,0,0); branch(above,"invalid"); // n > 4096
    emit(0x31,0xc0,0x48,0x85,0xd2); branch(equal,"return");
    emit(0x48,0x85,0xc9); branch(equal,"invalid");

    label("pass");
    if (variant === "length") {
      // Without a filter, the answer is known from the input length.
      emit(0x48,0x89,0xd0);                    // mov rax,rdx
    } else {
      emit(0x31,0xc0,0x45,0x31,0xc9);            // eax = r9d = 0
      if (variant === "avx2") {
        emit(0x49,0x89,0xd3,0x49,0x83,0xe3,0xf0); // r11 = n & -16
        branch(equal,"tail");
        emit(0xc5,0xed,0xef,0xd2,                 // vpxor ymm2,ymm2,ymm2
             0xc5,0xe5,0xef,0xdb,                 // vpxor ymm3,ymm3,ymm3
             0xc5,0xdd,0xef,0xe4);                // vpxor ymm4,ymm4,ymm4
        label("vector");
        emit(0xc4,0xa1,0x7e,0x6f,0x04,0x49);      // vmovdqu ymm0,[rcx+r9*2]
        if (spec.parity) {
          emit(0xc5,0xf5,0x71,0xf0,15,           // vpsllw ymm1,ymm0,15
               0xc5,0xf5,0x71,0xe1,15,           // vpsraw ymm1,ymm1,15
               0xc5,0xf5,even?0xdf:0xdb,0xc0);    // vpandn / vpand
        }
        // A pair of INT16_MIN squares is 2^31. Zero-extend before summing.
        emit(0xc5,0xfd,0xf5,0xc0,                 // vpmaddwd ymm0,ymm0,ymm0
             0xc5,0xfd,0x62,0xca,                 // vpunpckldq ymm1,ymm0,ymm2
             0xc5,0xfd,0x6a,0xc2,                 // vpunpckhdq ymm0,ymm0,ymm2
             0xc5,0xe5,0xd4,0xd9,                 // vpaddq ymm3,ymm3,ymm1
             0xc5,0xdd,0xd4,0xe0,                 // vpaddq ymm4,ymm4,ymm0
             0x49,0x83,0xc1,16,0x4d,0x39,0xd9); // r9 += 16; cmp r9,r11
        branch(below,"vector");
        emit(0xc5,0xe5,0xd4,0xdc,                 // vpaddq ymm3,ymm3,ymm4
             0xc4,0xe3,0x7d,0x39,0xd8,1,         // vextracti128 xmm0,ymm3,1
             0xc5,0xf9,0xd4,0xc3,                 // vpaddq xmm0,xmm0,xmm3
             0xc5,0xf1,0x73,0xd8,8,               // vpsrldq xmm1,xmm0,8
             0xc5,0xf9,0xd4,0xc1,                 // vpaddq xmm0,xmm0,xmm1
             0xc4,0xe1,0xf9,0x7e,0xc0,           // vmovq rax,xmm0
             0xc5,0xf8,0x77);                     // vzeroupper
      } else if (variant === "unroll4") {
        emit(0x49,0x89,0xd3,0x49,0x83,0xe3,0xfc); // r11 = n & -4
        branch(equal,"tail");
        label("four");
        for (let i=0;i<4;i++) one(i,"skip"+i,false);
        emit(0x49,0x83,0xc1,4,0x4d,0x39,0xd9);
        branch(below,"four");
      }
      label("tail");
      emit(0x49,0x39,0xd1); branch(atLeast,"done");
      label("single");
      one(0,"advance",variant==="mask");
      emit(0x49,0xff,0xc1,0x49,0x39,0xd1);        // inc r9; cmp r9,rdx
      branch(below,"single");
      label("done");
    }
    emit(0x41,0xff,0xc8); branch(different,"pass");
    label("return");
    emit(0xc3);
    label("invalid");
    emit(0x48,0xb8,0,0,0,0,0,0,0,0x80,0xc3);  // return INT64_MIN

    const code = Uint8Array.from(bytes), view = new DataView(code.buffer);
    for (const [pos,target] of fixups) {
      if (!labels.has(target)) throw Error("Unknown branch target");
      view.setInt32(pos,labels.get(target)-pos-4,true);
    }
    return {code,batch};
  }

  // Minimal PE32+ image, two sorted exports, no imports, no DllMain.
  // This leaf uses only relative branches, so the relocation block is empty.
  function library({code,batch}) {
    if (code.length > 512) throw Error("Text section overflow");
    const file = new Uint8Array(2048), view = new DataView(file.buffer);
    const word = (offset,n) => view.setUint16(offset,n,true);
    const dword = (offset,n) => view.setUint32(offset,n,true);
    const ascii = (offset,s) => file.set(new TextEncoder().encode(s),offset);
    ascii(0,"MZ"); dword(0x3c,0x80);
    ascii(0x80,"PE"); word(0x84,0x8664); word(0x86,3);
    word(0x94,240); word(0x96,0x2022);
    const o = 0x98;
    word(o,0x20b); dword(o+4,512); dword(o+8,1024); dword(o+20,0x1000);
    view.setBigUint64(o+24,0x180000000n,true);
    dword(o+32,4096); dword(o+36,512);
    word(o+40,6); word(o+48,6); dword(o+56,16384); dword(o+60,512);
    word(o+68,3); word(o+70,0x160);
    for (const pos of [72,88]) {
      dword(o+pos,0x100000); dword(o+pos+8,4096);
    }
    dword(o+108,16); dword(o+112,0x2000); dword(o+116,0x80);
    dword(o+152,0x3000); dword(o+156,12);
    function section(i,name,length,flags) {
      const h = o+240+(i-1)*40;
      ascii(h,name); dword(h+8,length); dword(h+12,i*4096);
      dword(h+16,512); dword(h+20,i*512); dword(h+36,flags);
    }
    section(1,".text",code.length,0x60000020);
    section(2,".rdata",128,0x40000040);
    section(3,".reloc",12,0x42000040);
    file.set(code,512);
    const e = 1024;
    dword(e+12,0x2040); dword(e+16,1); dword(e+20,2); dword(e+24,2);
    dword(e+28,0x2028); dword(e+32,0x2030); dword(e+36,0x2038);
    dword(e+40,0x1000+batch); dword(e+44,0x1000);
    dword(e+48,0x2050); dword(e+52,0x2060);
    word(e+56,0); word(e+58,1);
    ascii(e+64,"noa.dll"); ascii(e+80,"noa_batch"); ascii(e+96,"noa_run");
    dword(1536,0x1000); dword(1540,12);
    return file;
  }

  function emit(spec,variant="scalar") {
    const encoded = encode(spec,variant);
    const image = library(encoded);
    return {target:"windows-x64",variant,available:variants(spec),codeBytes:encoded.code.length,
      format:"PE32+",dllBase64:btoa(String.fromCharCode(...image))};
  }
  return {emit,variants};
})();
if (typeof module !== "undefined") module.exports = NOAX64;
