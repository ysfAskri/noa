"use strict";
// Specialize a single forward loop for each supported pipeline. Only fixed
// instruction templates reach the encoder. Input values go in linear memory.
const NOAWasm = (() => {
  const cache = new Map();
  function length(n) {
    return n < 128 ? [n] : [(n & 127) | 128,...length(n >>> 7)];
  }
  const sized = bytes => [...length(bytes.length),...bytes];
  function constant(x) {
    const view = new DataView(new ArrayBuffer(8));
    view.setFloat64(0,x,true);
    return [0x44,...new Uint8Array(view.buffer)];
  }
  function encode(ops) {
    const get = i => [0x20,i], set = i => [0x21,i];
    // (param $end i32) (result f64) (local $ptr i32) (local $x $acc f64)
    const end = 0, ptr = 1, x = 2, acc = 3;
    const body = [
      2,1,0x7f,2,0x7c,             // local groups
      0x02,0x40,0x03,0x40,         // block $exit, loop $next
      ...get(ptr),...get(end),0x4f,0x0d,1,
      ...get(ptr),0x2b,3,0,...set(x),
      ...get(ptr),0x41,8,0x6a,...set(ptr)
    ];
    for (const op of ops.slice(0,-1)) {
      if (op === "square") {
        // Never allow a later filter to hide an intermediate overflow.
        body.push(...get(x),...get(x),0xa2,0x22,x,...constant(Infinity),0x61,
          0x04,0x40,...constant(Infinity),0x0f,0x0b);
      } else {
        // trunc(x/2)*2 stays in f64, including above the i32 range.
        body.push(...get(x),...get(x),...constant(0.5),0xa2,0x9d,...constant(2),0xa2);
        if (op === "odd") body.push(0xa1,0x99,...constant(1)); // abs(x - evenPart)
        body.push(0x62,0x0d,0); // continue if unequal
      }
    }
    body.push(...get(acc),...(ops.at(-1)==="sum" ? get(x) : constant(1)),0xa0,...set(acc),
      0x0c,0,0x0b,0x0b,...get(acc),0x0b);
    const section = (id,bytes) => [id,...sized(bytes)];
    return Uint8Array.from([
      0,97,115,109,1,0,0,0,
      ...section(1,[1,0x60,1,0x7f,1,0x7c]), // (i32) -> f64
      ...section(3,[1,0]),
      ...section(5,[1,1,1,1]),             // exactly one 64 KiB page
      ...section(7,[2,3,109,101,109,2,0,3,114,117,110,0,0]), // mem, run
      ...section(10,[1,...sized(body)])
    ]);
  }
  function kernel(ops) {
    if (typeof WebAssembly === "undefined" || ops.length > 9 ||
        !["sum","count"].includes(ops.at(-1)) ||
        !ops.slice(0,-1).every(op => ["even","odd","square"].includes(op))) return null;
    const key = ops.join(",");
    if (cache.has(key)) return cache.get(key);
    const bytes = encode(ops);
    if (!WebAssembly.validate(bytes)) throw Error("Invalid generated WebAssembly");
    const {mem,run} = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
    const buffer = new Float64Array(mem.buffer);
    const compute = values => {
      buffer.set(values);
      return run(values.length*8);
    };
    if (cache.size >= 32) cache.delete(cache.keys().next().value);
    cache.set(key,compute);
    return compute;
  }
  return {kernel};
})();
if (typeof module !== "undefined") module.exports = NOAWasm;
