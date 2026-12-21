"use strict";
// Shared x64 runtime templates. Internal scalar values travel as 64-bit bits.
// System functions use the platform ABI via the foreign-call adapter in exe.js.
function NOASystem({linux,emit,code,label,ref,jump,jcc,call,imm,mov,stack,begin,end,die,foreign,strings,fresh}) {
  const A=0,C=1,D=2,T=10;
  const flags=new Set(),constants=new Map();
  const use=name=>{flags.add(name);call(name);};
  function address(reg,text,path=false) {
    const wide=path && !linux,key=(wide?"w":"a")+text;
    if(!constants.has(key)) {
      const bytes=wide?new Uint8Array((text.length+1)*2):new TextEncoder().encode(text+"\0");
      if(wide) {
        const view=new DataView(bytes.buffer);
        for(let i=0;i<text.length;i++) view.setUint16(i*2,text.charCodeAt(i),true);
      }
      const id=fresh();strings.push([id,bytes]);constants.set(key,id);
    }
    ref(constants.get(key),reg>=8?0x4c:0x48,0x8d,5+(reg&7)*8);
  }
  function ensure(cc,status) {
    const good=fresh();jcc(cc,good);die(status);label(good);
  }
  const pointer=status=>{emit(0x48,0x85,0xc0);ensure(5,status);};
  const success=()=>{emit(0x85,0xc0);ensure(4,77);};
  function bits(n) {
    const v=new DataView(new ArrayBuffer(8));
    v.setFloat64(0,n,true);
    return v.getBigInt64(0,true);
  }
  function finite() {
    // Drop the sign and isolate the binary64 exponent.
    mov(T,A);emit(0x49,0xd1,0xe2,0x49,0xc1,0xea,53,0x41,0x81,0xfa,255,7,0,0);
    ensure(5,75);
  }
  const fromXMM=()=>emit(0x66,0x48,0x0f,0x7e,0xc0);
  function float(x,expr,pair) {
    const [op,a,b,c]=x;
    if(op==="float") return imm(A,bits(a));
    if(op==="f64") {expr(a);emit(0xf2,0x48,0x0f,0x2a,0xc0);return fromXMM();}
    if(op==="fneg") {expr(a);return emit(0x48,0x0f,0xba,0xf8,63);}
    if(op==="i64") {
      expr(a);mov(T,A);
      emit(0x66,0x48,0x0f,0x6e,0xc0,0xf2,0x48,0x0f,0x2c,0xc0);
      // CVTTSD2SI yields INT64_MIN both on overflow and for exact -2^63.
      imm(C,-(1n<<63n));emit(0x48,0x39,0xc8);
      const ok=fresh();jcc(5,ok);
      imm(C,bits(-(2**63)));emit(0x49,0x39,0xca);ensure(4,75);label(ok);return;
    }
    pair(b,c);
    emit(0x66,0x48,0x0f,0x6e,0xc0,0x66,0x49,0x0f,0x6e,0xca);
    if(op==="fcmp") {
      const cc={eq:4,ne:5,lt:2,le:6,gt:7,ge:3}[a];
      emit(0x66,0x0f,0x2e,0xc1,0x0f,0x90+cc,0xc0,0x0f,0xb6,0xc0);
    } else {
      if(a==="div") {emit(0x49,0xd1,0xe2);ensure(5,70);}
      emit(0xf2,0x0f,{add:0x58,sub:0x5c,mul:0x59,div:0x5e}[a],0xc1);
      fromXMM();finite();
    }
  }

  function create(slot,value,op,expr) {
    flags.add("alloc");
    if(op==="read_file" || op==="read_numbers") {
      address(C,value,true);use("read");
      if(op==="read_numbers") use("parseNumbers");
    } else {
      expr(value);mov(C,A);imm(D,slot.type==="u8"?1n:8n);call("alloc");
    }
  }
  function write(path,value,type,append,expr,base,live) {
    const mode=append?"ab":"wb";
    flags.add("save");
    if(type==="text" || type==="u8") {
      if(type==="text") {
        address(D,value);imm(8,BigInt(new TextEncoder().encode(value).length));
      } else {
        live(value,C);mov(D,C);stack(8,base(value)+8,true);
      }
      address(C,path,true);address(9,mode,true);call("save");
    } else {
      expr(value);mov(C,A);address(D,path,true);address(8,mode,true);
      use(type==="f64"?"saveFloat":"saveInt");
    }
  }
  function init() {
    if(!linux && (flags.has("printFloat") || flags.has("saveFloat"))) {
      imm(C,1n);foreign("_set_output_format"); // two-digit exponents like Linux
    }
  }
  function finish() {
    if(flags.has("alloc")) {
      begin("alloc");
      emit(0x48,0x81,0xf9);code.u32(1048576);ensure(6,74);
      stack(C,40,false);
      emit(0x48,0xff,0xc1); // non-null zero-length arrays, one spare NUL for parsing
      foreign("calloc");pointer(74);stack(D,40,true);end();

      // Resize by allocating a zeroed replacement and copying the common prefix.
      begin("resize",[12,13,14,15]);
      mov(12,C);mov(13,D);mov(14,8);mov(C,9);mov(D,14);call("alloc");
      mov(15,A);stack(D,40,false);
      emit(0x49,0x39,0xd5,0x4c,0x0f,0x47,0xea,0x4d,0x0f,0xaf,0xee);
      mov(C,15);mov(D,12);mov(8,13);foreign("memcpy");
      mov(C,12);foreign("free");mov(A,15);stack(D,40,true);end();
    }
    const open=()=>{foreign(linux?"fopen":"_wfopen");pointer(77);};
    if(flags.has("read")) {
      begin("read",[12,13,14]);
      address(D,"rb",true);open();mov(12,A);
      imm(C,1048576n);imm(D,1n);call("alloc");mov(13,A);
      mov(C,13);imm(D,1n);imm(8,1048577n);mov(9,12);foreign("fread");mov(14,A);
      mov(C,12);foreign("ferror");success();
      mov(C,12);foreign("fclose");success();
      emit(0x49,0x81,0xfe);code.u32(1048576);ensure(6,77);
      mov(A,13);mov(D,14);end();
    }
    if(flags.has("parseNumbers")) {
      // Input RAX=zero-terminated bytes, RDX=length. Validate ASCII before
      // strtod so embedded NULs, hex numbers, NaNs and infinities are rejected.
      begin("parseNumbers",[12,13,14,15]);
      mov(12,A);mov(13,D);stack(A,40,false);
      mov(C,D);imm(D,8n);call("alloc");mov(14,A);
      emit(0x4d,0x01,0xe5); // r13 = end
      label("validateByte");
      emit(0x4d,0x39,0xec);jcc(3,"validated");
      emit(0x41,0x0f,0xb6,0x04,0x24,0x49,0xff,0xc4);
      for(const ch of [32,43,45,46,69,101]) {emit(0x3c,ch);jcc(4,"validateByte");}
      emit(0x3c,9);jcc(2,"badNumber");emit(0x3c,13);jcc(6,"validateByte");
      emit(0x3c,48);jcc(2,"badNumber");emit(0x3c,57);jcc(6,"validateByte");
      label("badNumber");die(78);
      label("validated");stack(12,40,true);imm(15,0n);
      label("nextToken");
      emit(0x4d,0x39,0xec);jcc(3,"parsed");
      emit(0x41,0x80,0x3c,0x24,32);jcc(7,"parseOne");
      emit(0x49,0xff,0xc4);jump("nextToken");
      label("parseOne");
      mov(C,12);emit(0x48,0x8d,0x54,0x24,48);foreign("strtod");
      fromXMM();finite();
      stack(D,48,true);emit(0x4c,0x39,0xe2);jcc(6,"badNumber");
      mov(12,D);emit(0x41,0x80,0x3c,0x24,32);jcc(7,"badNumber");
      emit(0x4b,0x89,0x04,0xfe,0x49,0xff,0xc7);jump("nextToken");
      label("parsed");stack(C,40,true);foreign("free");mov(A,14);mov(D,15);end(56);
    }
    if(flags.has("save")) {
      begin("save",[12,13,14]);
      mov(12,D);mov(13,8);mov(D,9);open();mov(14,A);
      mov(C,12);imm(D,1n);mov(8,13);mov(9,14);foreign("fwrite");
      emit(0x4c,0x39,0xe8);ensure(4,77);
      mov(C,14);foreign("fclose");success();end();
    }
    for (const name of ["printFloat","saveFloat","saveInt"]) {
      if(!flags.has(name)) continue;
      const isFloat=name!=="saveInt",print=name==="printFloat";
      begin(name,[12,13]);
      mov(12,D);mov(13,8);mov(9,C);
      emit(0x48,0x8d,0x4c,0x24,48);
      imm(D,64n);address(8,isFloat?"%.15g":linux?"%lld":"%I64d");
      if(isFloat) emit(0x66,0x49,0x0f,0x6e,linux?0xc1:0xd9);
      foreign(linux?"snprintf":"_snprintf",isFloat);
      emit(0x83,0xf8,64);ensure(2,75);
      if(print) {
        mov(D,A);emit(0x48,0x8d,0x4c,0x24,48,0x66,0xc7,0x04,0x11,13,10,0x48,0x83,0xc2,2);
        call("write");
      } else {
        mov(C,12);emit(0x48,0x8d,0x54,0x24,48);mov(8,A);mov(9,13);call("save");
      }
      end(120);
    }
  }
  return {float,create,write,printFloat:()=>use("printFloat"),init,finish};
}
if(typeof module!=="undefined") module.exports=NOASystem;
