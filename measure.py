"""Private Windows measurement worker for the DLLs emitted by tune.js.

Uses the OS loader and Python standard library. No external assembler or C
compiler. Only the fixed filenames created in the private job directory
are passed to the loader. Input arrays are always passed separately.
"""
import ctypes as ct
import json
import platform
import statistics
import sys
import time
from pathlib import Path

INVALID = -(1 << 63)
I16 = ct.c_int16
ARGS = [ct.POINTER(I16), ct.c_size_t]


def supports_avx2():
    check = ct.WinDLL("kernel32").IsProcessorFeaturePresent
    check.argtypes = [ct.c_uint32]
    check.restype = ct.c_int
    return bool(check(40))


def load(variant):
    dll = ct.WinDLL(str(Path.cwd() / (variant + ".dll")))
    run, batch = dll.noa_run, dll.noa_batch
    run.argtypes, batch.argtypes = ARGS, ARGS + [ct.c_uint32]
    run.restype = batch.restype = ct.c_int64
    return run, batch


def verify(run, batch, tests):
    if (run(None, 0) != 0 or run(None, 1) != INVALID or
            run(None, 4097) != INVALID or batch(None, 0, 0) != INVALID):
        return False
    for data, n, expected in tests:
        if run(data, n) != expected or batch(data, n, 3) != expected:
            return False
    return True


def measure(batch, test, reps):
    data, n, expected = test
    start = time.perf_counter_ns()
    actual = batch(data, n, reps)
    elapsed = time.perf_counter_ns() - start
    if actual != expected:
        raise ValueError("Result changed during measurement")
    return elapsed


def main(job):
    if sys.platform != "win32" or ct.sizeof(ct.c_void_p) != 8 or platform.machine().lower() not in ("amd64", "x86_64"):
        raise ValueError("Python x64 for Windows required")
    tests = [((I16 * len(a))(*a), len(a), y) for a, y in job["tests"]]
    sample = tests[0]
    avx2 = supports_avx2()
    passing, rejected = {}, {}
    for variant in ["scalar", "unroll4", "mask", "avx2", "length"]:
        if variant not in job["variants"]:
            continue
        if variant == "avx2" and not avx2:
            rejected[variant] = "CPU"
            continue
        run, batch = load(variant)
        if not verify(run, batch, tests):
            rejected[variant] = "MISMATCH"
            continue
        passing[variant] = batch
    result = {"checkedInputs": len(tests), "avx2": avx2, "rejected": rejected}
    if not passing:
        return result
    if job["cached"] or job["checkOnly"] or sample[1] == 0:
        winner = next(iter(passing))
        return dict(result, winner=winner, passing=list(passing),
                    skipped="cache" if job["cached"] else "validation" if job["checkOnly"] else "empty",
                    value=passing[winner](sample[0], sample[1], 1))

    # Calibrate each variant, then rotate execution order to reduce drift.
    repeats, times = {}, {}
    for variant, batch in passing.items():
        reps = 64
        while reps < 1000000 and measure(batch, sample, reps) < 1200000:
            reps = min(reps * 2, 1000000)
        repeats[variant] = reps
        times[variant] = []
    order = list(passing)
    for i in range(11):
        for name in order:
            ns = measure(passing[name], sample, repeats[name])
            if i >= 2:
                times[name].append(ns / repeats[name])
        order = order[1:] + order[:1]
    medians = {v: statistics.median(data) for v, data in times.items()}
    winner = min(medians, key=medians.get)
    return dict(result, winner=winner,
                value=passing[winner](sample[0], sample[1], 1),
                medianNs={v: round(ns, 3) for v, ns in medians.items()},
                repeats=repeats, rounds=9)


if __name__ == "__main__":
    try:
        print(json.dumps(main(json.load(sys.stdin))))
    except (OSError, ValueError, KeyError) as error:
        print(json.dumps({"error": str(error)}))
        sys.exit(1)
