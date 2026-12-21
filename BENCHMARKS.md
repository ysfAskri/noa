# NØA 0.2 measurements

## Native code

Question: how fast is a function generated from [even → square → sum](examples/energy.json) on an in-memory array of signed 16-bit integers?

The native target emits C with explicit AVX2 intrinsics. The two handwritten C baselines use a conditional and a branchless expression respectively. The same optimizing compiler processes all three together. It may vectorize any baseline. The comparison measures implementation choices, including the use of intrinsics. A C programmer could write the same intrinsics.

| Values | C conditional | C branchless | NØA generated C, AVX2 | Fastest C baseline / NØA |
| ---: | ---: | ---: | ---: | ---: |
| 8 | 8.68 ns | 9.39 ns | 10.01 ns | 0.87× |
| 256 | 117.87 ns | 104.98 ns | 42.28 ns | 2.48× |
| 4,096 | 1,826.87 ns | 1,498.70 ns | 688.20 ns | 2.18× |

Local Windows x64 run on an Intel Core Ultra 9 185H with Zig 0.17.1 as the C compiler. Each cell is the median of three process medians. Each process runs three warm-up rounds and nine timed batches, rotating function order. The 4,096-element NØA medians were 677.01, 688.20 and 702.27 ns. No CPU pinning. Frequencies, cache residency and other workloads can affect these times.

The [harness](benchmark.c) repeatedly uses the same prepared, seeded input via volatile function pointers and consumes the sums. It excludes JSON parsing, generation, compilation, allocation and I/O. It checks lengths 0–4,096 against the C reference, an all-−32768 array, empty input and invalid size/pointer guards. This is a hot-loop microbenchmark. It says nothing about relative performance on general programs, handwritten SIMD, Rust or Rattle.

### Reproduce

From the repository root, generate the header with Node.js. The command writes `generated.h`.

```sh
node -e "const r=require('./noa').request({action:'emitC',program:require('./examples/energy.json')}); if(!r.ok) throw Error(r.error.message); require('fs').writeFileSync('generated.h',r.source)"
```

On an AVX2-capable Windows computer with Zig on the path, run the following. Repeat the executable three times to reproduce the aggregation.

```powershell
zig cc -O3 -mavx2 benchmark.c -o perf.exe
.\perf.exe
```

A compiler such as Clang can also build the source. Omit the AVX2 flag and target a baseline CPU to test the portable fallback. Check the mode printed by the harness. Only run AVX2 binaries on compatible CPUs.

With AVX2 explicitly disabled, a separate local run at 4,096 elements measured 3,377 ns for generated portable C versus 2,325 ns for the branchless baseline. The speedup above depends on the specialized vector path.

### Differential tests

The following optional test compares 12 generated functions against precomputed JS VM results on 50 inputs each. The inputs include all 65,536 signed 16-bit values across 16 full-size batches, plus boundary cases and tails. A batch tests one aggregate result, not every possible array.

```powershell
node test-native.js | Set-Content conformance.c -Encoding utf8
zig cc -O3 -mavx2 conformance.c -o conformance.exe
.\conformance.exe
```

### Numeric contract

The emitted C function takes a valid pointer to at least `n` signed 16-bit elements, with `0 ≤ n ≤ 4096`. It returns `INT64_MIN` for excessive length or a null pointer with positive length. The caller owns the buffer. A null pointer with zero length is valid.

Each square is at most 2³⁰. The sum is bounded by 2⁴², which fits both the reference VM's exact integer range and a signed 64-bit accumulator. Two adjacent −32768 inputs produce a pair sum of 2³¹. The vector path zero-extends that 32-bit pattern before accumulation. This argument covers these bounds only. No compiler proof has been produced.

## WebAssembly

Run `node benchmark.js` to compare the JS interpreter with a fused Wasm loop for the same operation over floating-point lists. This benchmark uses a different representation and input distribution from the native test. It includes validation, execution planning and transfer to Wasm memory, with warm modules. It excludes process startup, JSON parsing and tracing. Nine measured batches follow three warm-up batches.

The ratio includes the effect of fusing three passes and avoiding intermediate arrays. For short lists, planning and transfer can dominate. A value above 1 in the JS/Wasm column means the Wasm path took less time.
