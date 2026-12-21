# NØA 0.4 · Structured programs

A program is a set of named functions. A zero-argument `main` is the entry point. The text syntax and JSON form use the same name resolution, integer semantics and compiler.

## CLI

```powershell
node cli.js check examples/energy.noa
node cli.js parse examples/energy.noa
node cli.js run examples/energy.noa 8
node cli.js build examples/energy.noa energy.exe
node cli.js build examples/energy.noa baseline.exe O0
.\energy.exe 8
```

The last command prints 120. Node.js 22+ is enough to build on any host. Run the resulting 64-bit console application on Windows x64. The builder creates new files only. `run` interprets the program locally and reports the simulated console output as JSON. It never launches a downloaded executable.

The [single-file playground](NOA.html) includes both **Programmes** for structured applications and **Graphes** for the earlier numeric DAGs. In Programmes, arguments are for preview only. Supply arguments to the exported program from a terminal.

## Language by example

```text
fn gcd(a, b) {
  while b != 0 {
    let remainder = a % b;
    a = b;
    b = remainder;
  }
  if a < 0 { return -a; }
  return a;
}

fn main() {
  print(gcd(arg(0, 84), arg(1, 30)));
  return 0;
}
```

- **Functions** use `fn`, take zero to four i64 arguments by value, and return i64. Forward calls and recursion are supported. Falling off the end returns zero. The low 32 bits of the return from main form the Windows exit status.
- **Bindings** use `let x = 1;`. Blocks have lexical scope. An inner declaration may shadow an outer one. Assignment uses `x = x + 1;`. Local types are i8, i16, i32 and i64 (default). For example `let a:i8 = 255;` stores −1. Narrowing happens on every write. Reads sign-extend to i64.
- **Arithmetic** uses signed 64-bit two's-complement wraparound. Integer division truncates toward zero. Remainder follows the dividend sign. Minimum i64 divided by −1 wraps to minimum i64. Decimal literals accept up to 20 digits. Unary minus is separate.
- **Expressions**, tightest first, support calls and indexing, unary `-` and `!`, then `* / %`, then `+ -`, then `< <= > >=`, then `== !=`, then `&&`, then `||`. Parentheses group expressions. Evaluation proceeds left to right. Zero is false. Comparisons and logical operators yield 0 or 1. Logical operators short-circuit.
- **Control flow** includes `if condition { ... } else { ... }`, `while condition { ... }` and `for i in lo..hi { ... }`. For evaluates both bounds once, counts upward by one and excludes hi. The loop variable is local. `continue;` in a for loop performs the increment before testing the bound. `break;` exits the nearest loop.
- **Arrays** use `let a = [3, 5, 8];`, `a[i] = 2;`, `print(a[i]);` and `len(a)`. They are nonempty, fixed-size local arrays of i64, zero indexed with bounds checks. Arrays cannot cross function boundaries. See [insertion sort](examples/sort.noa).
- **Console** supports `print(expr);` and `print("text");`. Each writes a line with CRLF. Literal strings use JSON escapes and output UTF-8 bytes. `arg(index, fallback)` reads a signed decimal command-line argument, with index 0 denoting the first argument after the executable name. The index must be a literal from 0 to 63. Missing or invalid values use the fallback (default 0). The fallback expression is evaluated before reading the argument.
- **Comments** begin with `//` and end at the next newline.

## Agent representation

Pass plain source text to the `parse` action to get a structured object, or build that object directly. For integers beyond JavaScript's safe integer range, use `["int","9223372036854775807"]`. A bare string expression refers to a local variable.

```json
{
  "functions": {
    "square": {"params":["x"], "body":[["return",["mul","x","x"]]]},
    "main": {
      "params":[],
      "body":[
        ["let","total",0],
        ["for","i",1,5,[
          ["if",["eq",["mod","i",2],0],[
            ["set","total",["add","total",["call","square","i"]]]
          ]]
        ]],
        ["print","total"],
        ["return",0]
      ]
    }
  }
}
```

Save this as `sample.json` and build with `node cli.js build sample.json sample.exe`. The output is 20. Graphs with `nodes` and `out` retain the older VM, Wasm and DLL targets.

| Purpose | Array form |
| --- | --- |
| Expressions | `[op,left,right]` with add, sub, mul, div, mod, lt, le, gt, ge, eq, ne, and, or |
| Unary | `["neg",value]`, `["not",value]` |
| Calls | `["call",name,...values]`, `["arg",index,fallback]` |
| Locals | `["let",name,value,type?]`, `["set",name,value]` |
| Arrays | `["array",name,values]`, `["at",name,index]`, `["put",name,index,value]`, `["len",name]` |
| Control | `["if",test,yes,no?]`, `["while",test,body]`, `["for",name,start,end,body]`, `["break"]`, `["continue"]` |
| Effects | `["text",string]`, `["print",expr]`, `["do",expr]`, `["return",expr]` |

## Compiler and limits

[program.js](program.js) parses source, resolves scopes and interprets programs. [exe.js](exe.js) lowers the checked program to machine code. [pe.js](pe.js) lays out code, constants, unwind information, Windows imports and relocation metadata in a PE32+ application. Windows provides console I/O, command-line splitting and process exit. The compiler does not generate C or require external build tools.

O2 is on by default. It folds constants, removes trivial arithmetic and unused code, inlines small leaf expressions with simple arguments in nonrecursive programs, assigns up to four frequently used locals to saved registers per function, selects immediate instructions and shifts, fuses comparisons with branches and shortens nearby jumps. O0 provides a baseline. This is static optimization. The profile-based DLL tuner remains specific to numeric graphs.

The prototype supports up to 128 functions, 128 scalar locals and 192 array elements across each function, 256 active calls, a bounded expression and block depth, and a 3,584-byte frame allocation limit. The interpreter additionally caps preview work and output. Native loops have no execution timeout. There is no floating-point syntax, heap allocation, mutable string type, file API or foreign function interface in this target. It is not a sandbox.

Native runtime failures terminate the process with code 70 for division by zero, 71 for excessive call depth, 72 for an output error or 73 for an out-of-range index. Deliberate returns from main can use these codes too. The interpreter returns structured errors.

Run `node test-exe.js` on Windows for differential tests against the interpreter or `node test-exe.js --static` for portable emission checks. Run `node benchmark-exe.js` on Windows to measure the two compilation modes.
