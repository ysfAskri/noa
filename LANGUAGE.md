# NØA 0.8 · Structured programs

A program is a set of named functions. A zero-argument `main` is the entry point. The text syntax and JSON form use the same name resolution, numeric semantics and compiler.

## CLI

```powershell
node cli.js check examples/energy.noa
node cli.js parse examples/energy.noa
node cli.js run examples/energy.noa 8
node cli.js build examples/energy.noa energy.exe
node cli.js build examples/energy.noa baseline.exe O0
.\energy.exe 8
```

The last command prints 120. Node.js 22+ is enough to build on any host. For Linux x86-64, use `node cli.js build examples/energy.noa energy.elf` or `node cli.js build examples/energy.noa energy --target linux-x64`. The two targets are `windows-x64` and `linux-x64`. The output extension selects the target unless you provide an explicit flag. The builder creates new files only. `run` interprets the program locally and reports the simulated console output as JSON. It never launches a downloaded executable.

The [single-file playground](NOA.html) includes **Agents IA** for repair and comparison, **Programmes** for structured applications and **Graphes** for numeric DAGs. In Programmes, arguments are for preview only. Supply arguments to the exported program from a terminal.

## Integer functions for agents

A leading `#` supplies the three signed integer parameters `a`, `b` and `c` from the command line. Missing arguments default to zero. Write just the function body, without braces. When embedding a generated body in an existing compact function, put `#` immediately after its opening brace. The following three sources are equivalent.

```text
#sum(D,d*d)
```

```text
@fn f(a,b,c){#sum(D,d*d)}f(arg(0),arg(1),arg(2))
```

```text
@fn f(a,b,c){sum(d,digits(a),d*d)}f(arg(0),arg(1),arg(2))
```

A bare final expression in a `#` body returns its value even with a trailing semicolon. In `@` mode alone a trailing semicolon still discards that expression. Use explicit returns inside nested blocks. All the ordinary compact statements, type checks, file policies and execution limits apply.

| Form | Expansion or effect |
| --- | --- |
| `#abs`, `#sign`, `#isqrt`, `#fact`, `#fib`, `#bitlen`, `#popcount`, `#reverse` | Call the named function with `a` |
| `#gcd`, `#lcm`, `#comb`, `#pow`, `#ceildiv`, `#min`, `#max` | Call it with `a,b` |
| `#clamp` | Call `clamp(a,b,c)` |
| `#sum(i*i)` | Sum squares from 1 to `a` inclusive |
| `#prod(b,i+1)` | Product over `i` from 1 to `b` inclusive |
| `#count(i%2==0)` | Number of even integers from 1 to `a` |
| `#sum(D)` | Sum the digits of `a` |
| `#count(D,d==0)` | Count decimal zeros in `a` |
| `#fib(a,b,c)` | Fibonacci recurrence with initial values `b` and `c` |

An explicitly declared local shadows the corresponding bare name. `#fib:=7;fib+fib(a)` adds seven to the Fibonacci number. `D` is shorthand for `digits(a)`. The mapped form `sum(D,expr)` and its `prod`, `min`, `max` and `count` equivalents bind `d`. Zero contributes one digit. The one-argument form `count(D)` includes zeros.

The short integer reductions `sum(E)`, `prod(E)` and `count(E)` bind `i` from 1 through `a` inclusive. With two arguments the first gives the inclusive upper bound instead. Nonpositive bounds give an empty range. The compiler evaluates the bound once, before introducing the local `i`. This also works inside ordinary functions that define the required names. Four-argument reductions keep their exclusive upper bound. The three-argument `fib(n,x,y)` accepts n ≥ 0 and uses fast doubling with the same i64 wraparound as `fib(n)`.

Run `node cli.js pack examples/digits.noac` to minimize UTF-8 bytes, or append `--tokens` to try the optional o200k_base tokenizer. See the [agent protocol](PROTOCOL.md) for tokenizer selection and safe embedding.

## Compact syntax for agents

A leading `@` selects compact syntax. The rest of the source is the body of an implicit zero-argument `main`, optionally preceded by named helper functions. All three of the following programs return 10 for input 4.

```text
@n:=arg(0);s:=0;for i:1..n+1{s+=i}^s
```

```text
@fn sum(n){^n*(n+1)/2}^sum(arg(0))
```

```text
fn main() {
  let n = arg(0);
  let s = 0;
  for i in 1..n+1 { s = s + i; }
  return s;
}
```

| Compact | Meaning |
| --- | --- |
| `x:=expr` | Declare an inferred local, array or buffer |
| `x+=expr` | Assign `x+expr` to x. Scalar updates also accept `-=`, `*=`, `/=` and `%=` |
| `for i:lo..hi{body}` | Count from lo up to but excluding hi |
| `^expr` | Return a scalar |
| Bare final expression | Return its value from a compact function or implicit main |
| `};` after a function or complete control statement | One trailing separator is accepted in either syntax |

Normal statements, including typed declarations, still work in compact mode. Grouping and precedence are unchanged. Helper functions precede the implicit main. Save short programs in a `.noa` file or send them directly in JSON. `node cli.js compact examples/energy.noa` prints a checked compact form. `parse` expands either spelling to the public tree. The [agent protocol](PROTOCOL.md) describes how to repair and rank these programs.

**Migrating from 0.6.** A compact function that previously ended in a discarded expression may now return its value. Use `@fn f(){7}f();` to discard the result and return zero. Removing the last semicolon returns seven. Statements in nested loop and conditional blocks still need an explicit `^` or `return` to exit the function. Declarations and assignments never become implicit returns. The long form keeps its explicit return rules.

## Integer library and reductions

| Expression | Result | Rule |
| --- | ---: | --- |
| `@sum(i,1,6,i*i)` | 55 | Sum squares from 1 through 5 |
| `@prod(i,1,5,i)` | 24 | Multiply four integers |
| `@count(i,0,9,i%2==0)` | 5 | Count nonzero predicates |
| `@sum(d,digits(123),d*d)` | 14 | Transform and accumulate decimal digits |
| `@count(d,digits(101),d==0)` | 1 | Count zeros |
| `@sum(digits(13,2))` | 3 | Sum binary digits |
| `@0?1/0:2**3**2` | 512 | Only the chosen branch runs |

`sum`, `prod`, `count`, `min` and `max` accept `(i,lo,hi,expression)`. Bounds are evaluated once, the iterator is local and `hi` is exclusive. For range `min` and `max` use a fresh iterator name to distinguish the operation from four scalar arguments. Empty ranges give 0 for sum and count, 1 for product and a domain error for min or max.

`digits(n,base)` streams nonnegative integers from the least significant digit, starting with a single zero for zero. The base defaults to ten and must be at least two. Use `digits` directly inside a reduction or `len`. Both `len(digits(n))` and `count(digits(n))` count all digits, including zeros. The mapped form `(d,digits(n),expression)` evaluates the expression once per digit. No array is created.

[The integer library](stdlib.js) links only the functions used. A declared function takes precedence over a library call of the same name.

- `abs(x)`, `sign(x)`, `min(x,y,...)`, `max(x,y,...)` and `clamp(x,lo,hi)` use signed i64. Min and max accept 2 to 32 scalars. Clamp requires ordered bounds.
- `ceildiv(x,y)` rounds toward positive infinity. `gcd(x,y)` and `lcm(x,y)` use integer arithmetic. `pow(x,n)` and `x**n` require a nonnegative exponent.
- `isqrt(n)`, `fact(n)`, `fib(n)`, `bitlen(n)`, `popcount(n)` and `reverse(n,base)` require nonnegative inputs. Square root rounds down. Fibonacci starts at 0 and 1. Reverse uses the same base rules as digits. Results wrap to i64, so factorial returns zero from 66 onward.
- `comb(n,k)` accepts n from 0 to 66 and nonnegative k. It returns zero for k greater than n.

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

- **Functions** use `fn`, take zero to four scalar arguments by value, and return a scalar. Parameters and results default to i64. Use `fn half(x: f64): f64 { return x / 2; }` for a floating-point signature. The return type of main is always i64. Forward calls and recursion are supported. Falling off the end returns zero. The low 32 bits of the return from main form the Windows and VM exit status. Linux shells see the low 8 bits.
- **Bindings** use `let x = 1;`. Blocks have lexical scope. An inner declaration may shadow an outer one. Assignment uses `x = x + 1;`. Local types are i8, i16, i32, i64 and f64. The initializer infers i64 or f64 unless you specify a type. For example `let a:i8 = 255;` stores −1. Narrow integer writes truncate. Reads sign-extend to i64.
- **Integer arithmetic** uses signed 64-bit two's-complement wraparound. Integer division truncates toward zero. Remainder follows the dividend sign. Minimum i64 divided by −1 wraps to minimum i64. Integer literals accept up to 20 digits. Unary minus is separate.
- **Expressions**, tightest first, support calls and indexing, right-associative `**`, unary `-` and `!`, `* / %`, `+ -`, shifts `<< >>`, `< <= > >=`, `== !=`, bitwise `&`, bitwise `|`, `&&`, `||` and `test ? yes : no`. Signed shifts use the low six bits of the count. Right shift extends the sign. Parentheses group expressions. Zero is false. Comparisons and logical operators yield 0 or 1. Logical operators short-circuit. A conditional evaluates only the selected branch and promotes mixed numeric results to f64.
- **Control flow** includes `if condition { ... } else { ... }`, `while condition { ... }` and `for i in lo..hi { ... }`. For evaluates both bounds once, counts upward by one and excludes hi. The loop variable is local. `continue;` in a for loop performs the increment before testing the bound. `break;` exits the nearest loop.
- **Arrays** use `let a = [3, 5, 8];`, `a[i] = 2;`, `print(a[i]);` and `len(a)`. They are nonempty, fixed-size local arrays of i64, zero indexed with bounds checks. Arrays cannot cross function boundaries. See [insertion sort](examples/sort.noa).
- **Console** supports `print(expr);` and `print("text");`. Each writes a line with CRLF. Literal strings use JSON escapes and output UTF-8 bytes. `arg(index, fallback)` reads a signed decimal command-line argument, with index 0 denoting the first argument after the executable name. The index must be a literal from 0 to 63. Missing or invalid values use the fallback (default 0). The fallback expression is evaluated before reading the argument.
- **Comments** begin with `//` and end at the next newline.

## Floating point and dynamic storage

`1.25`, `0.0` and `3e-7` are finite binary64 literals. The arithmetic operators `+ - * /` and comparisons promote mixed operands to f64. `%` requires integers. Use `f64(n)` for explicit conversion or `i64(x)` to truncate toward zero after a range check. Integers greater than 2⁵³ in magnitude can lose precision when converted to f64. Non-finite results and division by either signed zero are runtime errors. Floating-point text uses up to 15 significant digits. Decimal conversion can round differently at a boundary on different hosts.

```text
fn main() {
  let a = alloc_f64(2);
  a[0] = 1.25;
  a[1] = a[0] * 2;
  resize(a, 3);
  print(a[1]);  // 2.5
  print(a[2]);  // 0
  free(a);
}
```

| Constructor | Element type | Initialization |
| --- | --- | --- |
| `alloc(n)` | signed i64 | zeros |
| `alloc_f64(n)` | binary64 | zeros |
| `bytes(n)` | unsigned byte | zeros, writes keep the low 8 bits |
| `read_file("input.bin")` | unsigned byte | raw file contents |
| `read_numbers("input.txt")` | binary64 | signed decimal numbers separated by ASCII whitespace |

Constructors appear on the right of a new `let`. Dynamic lengths range from 0 to 1,048,576 elements. `len(a)` gives the element count. `resize(a,n)` preserves the common prefix and zeroes any new elements. `free(a)` releases storage early. Reading, writing, resizing or freeing a released buffer is an error. Live buffers are automatically released when their declaring block exits, including `return`, `continue` and `break`. Arrays stay local to their function.

## File access

`write_file("out", value)` creates or replaces a file. `append_file("out", value)` creates it if missing or adds to the end. Write a byte buffer, a UTF-8 string literal, an integer or a floating-point number. Output has no implicit line ending. Use `append_file("out", "\n");` for LF. File names are nonempty string literals up to 240 UTF-16 code units with no NUL. Each input file is limited to 1 MiB. `read_numbers` accepts decimal exponents and returns an empty buffer for empty or whitespace-only input.

The browser and structured requests in the [agent protocol](PROTOCOL.md) use virtual files. Test [mean.noa](examples/mean.noa) without touching program data on disk.

```sh
node cli.js check examples/mean.noa
node cli.js verify examples/mean.noa examples/mean-cases.json
node cli.js compile examples/mean.noa examples/mean-cases.json --target linux-x64
```

Native executables and `node cli.js run-files examples/mean.noa` use **real files**. Paths are relative to the process working directory unless absolute. The sample reads [measures.txt](examples/measures.txt) and replaces `mean.txt` in that directory. Use a fresh directory with a copy of the input. Programs can have side effects even when a later operation fails.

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
| Expressions | `[op,left,right]` with add, sub, mul, div, mod, lt, le, gt, ge, eq, ne, and, or, band, bor, shl, shr, power |
| Conditional | `["choose",test,yes,no]` |
| Numeric values | `["int","-76"]`, `["float",1.25]`, `["f64",value]`, `["i64",value]` |
| Function signature | `{"params":[["sum","f64"],"n"],"returns":"f64","body":[["return",["div","sum","n"]]]}` |
| Buffers | `["alloc",name,n]`, `["alloc_f64",name,n]`, `["bytes",name,n]`, `["resize",name,n]`, `["free",name]` |
| File input | `["read_file",name,path]`, `["read_numbers",name,path]` |
| File output | `["write_file",path,value]`, `["append_file",path,["string","\n"]]`. A value may be an expression, a byte buffer name or tagged literal text. |
| Unary | `["neg",value]`, `["not",value]` |
| Calls | `["call",name,...values]`, `["arg",index,fallback]` |
| Locals | `["let",name,value,type?]`, `["set",name,value]` |
| Arrays | `["array",name,values]`, `["at",name,index]`, `["put",name,index,value]`, `["len",name]` |
| Control | `["if",test,yes,no?]`, `["while",test,body]`, `["for",name,start,end,body]`, `["break"]`, `["continue"]` |
| Effects | `["text",string]`, `["print",expr]`, `["do",expr]`, `["return",expr]` |

## Compiler and limits

[program.js](program.js) parses source, resolves scopes and interprets programs. [exe.js](exe.js) lowers the checked program to machine code. [pe.js](pe.js) lays out code, constants, unwind information, Windows imports and relocation metadata in a PE32+ application. [elf.js](elf.js) emits ELF64 for Linux x86-64. [system.js](system.js) implements floating-point operations with SSE2 and emits calls to the system runtime for storage, file operations and decimal conversion. These features use msvcrt.dll on Windows and glibc on Linux. The compiler does not generate C or require external build tools.

O2 is on by default. It folds constants, removes trivial arithmetic and unused code, inlines small leaf expressions with simple arguments in nonrecursive programs, assigns up to four frequently used locals to saved registers per function, selects immediate instructions and shifts, fuses comparisons with branches and shortens nearby jumps. O0 provides a baseline. This is static optimization. The profile-based DLL tuner remains specific to numeric graphs.

The prototype supports 128 functions, up to 128 scalar locals and 192 cells per function for array storage, 256 active calls and a 3,584-byte frame allocation limit. A fixed array consumes one cell per element. A dynamic buffer consumes two cells plus heap space. The VM limits live buffer storage to 64 MiB, total buffer allocations to 256 MiB and virtual file copies to 64 MiB per run. Each virtual output file can contain at most 1 MiB. The VM also caps steps and console output. Native loops have no execution timeout.

| Status | Error | Meaning |
| ---: | --- | --- |
| 70 | DIV_ZERO | Division by zero |
| 71 | RECURSION | Call depth exceeded |
| 72 | OUTPUT | Console output failed |
| 73 | BOUNDS | Array index out of range |
| 74 | MEMORY | Invalid size or failed allocation |
| 75 | FLOAT | Non-finite result or out-of-range conversion |
| 76 | FREED | Use after release or duplicate release |
| 77 | FILE | File access failed or input too large |
| 78 | NUMBER | Invalid decimal data |
| 81 | DOMAIN | Invalid input to an integer helper or reduction |

A deliberate return from main can use these statuses too. The interpreter reports errors separately. Run `node test-v8.js`, `node test-v7.js`, `node test-v6.js`, `node test-v5.js` and `node test-exe.js` on Windows or Linux x64 for differential tests against the interpreter. Add `--static` for emission checks only. Run `node benchmark-exe.js` on Windows to measure the two compilation modes.
