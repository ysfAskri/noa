"""100 fixed integer problems, six independent examples per problem, not sent to the agent."""
import math, json, itertools, statistics
from pathlib import Path
problems=[]
def task(group,desc,values,oracle):
    tests=[]
    for args in values:
        v=(args,) if isinstance(args,int) else args
        result=int(oracle(*v))
        assert -(2**63)<=result<2**63
        tests.append(dict(args=list(v)+(3-len(v))*[0],value=str(result)))
    assert len(tests)==6 and len({tuple(t['args']) for t in tests})==6
    problems.append(dict(id=len(problems)+1,group=group,task=desc,tests=tests))
A=[(0,0),(1,-1),(-7,3),(8,12),(-11,-23),(99,5)]
B=[(1,1),(3,2),(4,7),(8,4),(25,9),(100,11)]
C=[(0,0,0),(1,-2,3),(5,5,1),(-5,-6,-2),(3,9,-3),(12,4,8)]
D=[(1,1,1),(2,3,4),(4,2,7),(5,5,5),(12,8,2),(8,9,7)]
U=[0,1,2,7,10,31]
P=[1,2,3,6,12,25]
S=[-9,-1,0,1,6,101]
G='Arithmetic'
task(G,'Sum of a and b.',A,lambda a,b:a+b)
task(G,'Subtract b from a.',A,lambda a,b:a-b)
task(G,'Product of a and b.',A,lambda a,b:a*b)
task(G,'Square of the difference a minus b.',A,lambda a,b:(a-b)**2)
task(G,'Compute a*b+c.',C,lambda a,b,c:a*b+c)
task(G,'Sum of squares of a,b,c.',C,lambda a,b,c:a*a+b*b+c*c)
task(G,'Ceiling of a divided by b, both positive.',B,lambda a,b:math.ceil(a/b))
task(G,'Remainder of a divided by b, both positive.',B,lambda a,b:a%b)
task(G,'Evaluate a*x*x+b*x+1 with x=c.',C,lambda a,b,c:a*c*c+b*c+1)
task(G,'Floor of the mean of a,b,c, all positive.',D,lambda a,b,c:(a+b+c)//3)
G='Conditions'
task(G,'Absolute value of a.',S,abs)
task(G,'Sign of a as -1, 0, or 1.',S,lambda a:(a>0)-(a<0))
task(G,'Larger of a and b.',A,max)
task(G,'Smallest of a,b,c.',C,min)
task(G,'Median of a,b,c.',C,lambda *v:statistics.median(v))
task(G,'Clamp a to the closed range [b,c], b<=c.',[(0,1,3),(4,1,3),(2,1,3),(-7,-8,-7),(-1,0,0),(9,9,10)],lambda a,b,c:min(max(a,b),c))
task(G,'1 if exactly two of a,b,c are equal, else 0.',C,lambda *v:len(set(v))==2)
task(G,'Count strictly positive values among a,b,c.',C,lambda *v:sum(x>0 for x in v))
task(G,'1 if a is divisible by 2 or 3 but not both, else 0.',[0,2,3,7,18,22],lambda a:(a%2==0)^(a%3==0))
task(G,'1 if a,b,c are strictly increasing or strictly decreasing, else 0.',[(1,2,3),(3,2,1),(1,3,2),(0,0,0),(-5,-2,1),(1,2,2)],lambda a,b,c:a<b<c or a>b>c)
G='Everyday'
task(G,'Full hours contained in a nonnegative seconds.',[0,1,3599,3600,7310,90001],lambda a:a//3600)
task(G,'Minute component 0..59 of a nonnegative seconds.',[0,60,3599,3600,7310,90001],lambda a:(a//60)%60)
task(G,'Hour 0..23 after adding b hours to hour a. Both nonnegative.',B,lambda a,b:(a+b)%24)
task(G,'Total seconds in a hours b minutes c seconds.',D,lambda a,b,c:a*3600+b*60+c)
task(G,'1 for Gregorian leap year a, else 0.',[1900,2000,2023,2024,2100,2400],lambda y:y%400==0 or (y%4==0 and y%100!=0))
task(G,'Days in month a (1..12) of a non-leap year.',[1,2,4,7,9,12],lambda a:[31,28,31,30,31,30,31,31,30,31,30,31][a-1])
task(G,'Price a cents after discount b percent, rounded down, a>=0, 0<=b<=100.',[(100,10),(19,50),(20,0),(7,100),(499,15),(199,23)],lambda a,b:a*(100-b)//100)
task(G,'Empty slots left after packing a items into the minimum number of boxes of capacity b, a>=0,b>0.',[(0,3)]+B[1:],lambda a,b:(-a)%b)
task(G,'Round nonnegative a to nearest multiple of ten, ties up.',[0,4,5,14,25,99],lambda a:10*((a+5)//10))
task(G,'Count billable units above a free quota of b for usage a, nonnegative.',B,lambda a,b:max(0,a-b))
G='Geometry'
task(G,'Perimeter of rectangle with positive sides a,b.',B,lambda a,b:2*(a+b))
task(G,'Area of rectangle with positive sides a,b.',B,lambda a,b:a*b)
task(G,'Floor of area of triangle with positive base a and height b.',B,lambda a,b:a*b//2)
task(G,'Manhattan distance of point (a,b) from origin.',A,lambda a,b:abs(a)+abs(b))
task(G,'Squared Euclidean distance of (a,b) from (c,c).',C,lambda a,b,c:(a-c)**2+(b-c)**2)
task(G,'1 if point (a,b) lies in or on circle at origin of radius c>=0, else 0.',[(3,4,5),(0,0,0),(5,5,6),(-1,0,2),(1,2,2),(0,-5,5)],lambda a,b,c:a*a+b*b<=c*c)
task(G,'1 if positive lengths a,b,c form a nondegenerate triangle, else 0.',D,lambda *v:sum(v)>2*max(v))
task(G,'1 if a,b,c form a right triangle, in any order, all positive, else 0.',[(3,4,5),(5,3,4),(1,2,3),(5,12,13),(2,2,2),(4,7,8)],lambda *v:sum(x*x for x in v)==2*max(v)**2)
task(G,'Total surface area of rectangular cuboid dimensions a,b,c.',D,lambda a,b,c:2*(a*b+b*c+a*c))
task(G,'Length of intersection of closed segments [0,a] and [b,c] where a>=0,b<=c.',[(2,3,5),(4,1,3),(3,-1,4),(4,-4,-1),(7,4,8),(0,0,1)],lambda a,b,c:max(0,min(a,c)-max(0,b)))
G='Sums'
task(G,'Sum of integers from 1 to a inclusive, a>=0.',U,lambda a:sum(range(a+1)))
task(G,'Sum of squares from 1 to a inclusive, a>=0.',U,lambda a:sum(i*i for i in range(a+1)))
task(G,'Sum of cubes from 1 to a inclusive, a>=0.',U,lambda a:sum(i**3 for i in range(a+1)))
task(G,'Sum of even integers from 1 to a inclusive, a>=0.',U,lambda a:sum(range(2,a+1,2)))
task(G,'Sum of odd integers from 1 to a inclusive, a>=0.',U,lambda a:sum(range(1,a+1,2)))
task(G,'Alternating sum 1-2+3-4+... through a, a>=0, empty sum 0.',U,lambda a:sum((-1)**(i+1)*i for i in range(1,a+1)))
task(G,'Sum of multiples of 3 or 5 in [1,a] without double counting, a>=0.',U,lambda a:sum(i for i in range(a+1) if i%3==0 or i%5==0))
task(G,'Number of integers in [1,a] divisible by b. Both positive.',B,lambda a,b:sum(i%b==0 for i in range(1,a+1)))
task(G,'Sum of all integers between a and b inclusive, in either order.',A,lambda a,b:sum(range(min(a,b),max(a,b)+1)))
task(G,'Sum of first a terms of progression starting at b with step c, a>=0.',D,lambda a,b,c:sum(b+c*i for i in range(a)))
G='Digits'
V=[0,7,10,101,9090,12345]
def digits(n):return list(map(int,str(n)))
task(G,'Number of decimal digits of nonnegative a, zero has one.',V,lambda n:len(str(n)))
task(G,'Sum of decimal digits of nonnegative a.',V,lambda n:sum(digits(n)))
task(G,'Product of decimal digits of nonnegative a, zero gives zero.',V,lambda n:math.prod(digits(n)))
task(G,'Reverse decimal digits of nonnegative a, discard leading zeros.',V,lambda n:int(str(n)[::-1]))
task(G,'Largest decimal digit of nonnegative a.',V,lambda n:max(digits(n)))
task(G,'Smallest decimal digit of nonnegative a.',V,lambda n:min(digits(n)))
task(G,'Count decimal zeros in nonnegative a, zero counts once.',V,lambda n:str(n).count('0'))
task(G,'Count odd decimal digits of nonnegative a.',V,lambda n:sum(x%2 for x in digits(n)))
task(G,'1 if the decimal digits of nonnegative a read the same backwards, else 0.',V,lambda n:str(n)==str(n)[::-1])
task(G,'Sum of squares of decimal digits of nonnegative a.',V,lambda n:sum(x*x for x in digits(n)))
G='Sequences'
def fib(n):
    x,y=0,1
    for _ in range(n):x,y=y,x+y
    return x
task(G,'Factorial of a, 0<=a<=12.',[0,1,2,5,9,12],math.factorial)
task(G,'Fibonacci term at a, F0=0,F1=1,0<=a<=31.',U,fib)
task(G,'Lucas term at a with L0=2,L1=1,Ln=L(n-1)+L(n-2),0<=a<=31.',U,lambda n:2*fib(n+1)-fib(n))
task(G,'Count ways to climb a stairs with steps 1 or 2, empty staircase has one way. 0<=a<=31.',U,lambda n:fib(n+1))
task(G,'Two to the power a, 0<=a<=31.',U,lambda n:2**n)
task(G,'Integer power a to exponent b, 0<=a<=10 and 0<=b<=9, 0^0=1.',[(0,0),(0,3),(2,0),(3,3),(7,5),(10,9)],pow)
task(G,'Sum 1+2+4+...+2^a, 0<=a<=31.',U,lambda n:2**(n+1)-1)
task(G,'Product of odd integers in [1,a], a=0 gives 1. 0<=a<=25.',[0,1,2,5,10,25],lambda n:math.prod(range(1,n+1,2)))
task(G,'a-th pentagonal number using a*(3*a-1)/2, a>=0.',U,lambda n:n*(3*n-1)//2)
task(G,'Sum of F0 through Fa inclusive, Fibonacci starts with 0,1 and 0<=a<=31.',U,lambda n:sum(fib(i) for i in range(n+1)))
G='Divisibility'
W=[1,2,6,13,28,36]
task(G,'Count positive divisors of positive a.',W,lambda n:sum(n%i==0 for i in range(1,n+1)))
task(G,'Sum positive divisors of positive a.',W,lambda n:sum(i for i in range(1,n+1) if n%i==0))
task(G,'Sum proper positive divisors of a>0, excluding itself.',W,lambda n:sum(i for i in range(1,n) if n%i==0))
task(G,'1 if positive a equals sum of its proper positive divisors, else 0.',W,lambda n:n==sum(i for i in range(1,n) if n%i==0))
task(G,'Greatest common divisor of positive a,b.',[(1,1),(6,9),(12,8),(17,13),(6,18),(33,99)],math.gcd)
task(G,'Least common multiple of positive a,b.',[(1,1),(6,9),(12,8),(17,13),(6,18),(33,99)],math.lcm)
task(G,'1 if positive a,b have no common divisor greater than 1, else 0.',B,lambda a,b:math.gcd(a,b)==1)
task(G,'Smallest divisor of a greater than one, a>=2.',[2,3,9,15,28,49],lambda n:next(i for i in range(2,n+1) if n%i==0))
task(G,'Greatest odd divisor of positive a.',W,lambda n:max(i for i in range(1,n+1,2) if n%i==0))
task(G,'Count consecutive divisions of positive a by 2 until odd.',[1,3,6,8,24,64],lambda n:(n&-n).bit_length()-1)
G='Discrete'
X=[0,1,2,9,16,63]
task(G,'Floor square root of nonnegative a.',X,math.isqrt)
task(G,'Ceiling square root of nonnegative a.',X,lambda n:math.ceil(math.sqrt(n)))
task(G,'1 if nonnegative a is a perfect square, else 0.',X,lambda n:math.isqrt(n)**2==n)
task(G,'1 if nonnegative a is an integer power of 2 including 1, else 0.',X,lambda n:n>0 and n&(n-1)==0)
task(G,'Number of ones in unsigned base two representation of a>=0.',X,int.bit_count)
task(G,'Number of binary digits of a>=0, zero has one.',X,lambda n:len(bin(n))-2)
task(G,'Largest power of two no greater than positive a.',P,lambda n:2**(n.bit_length()-1))
task(G,'Minimum nonnegative k such that 2^k>=a, for positive a.',P,lambda n:(n-1).bit_length())
task(G,'Distance from a to the closest perfect square, for a>=0.',X,lambda n:min(abs(n-i*i) for i in range(10)))
task(G,'Smallest nonnegative n satisfying n*(n+1)/2>=a, a>=0.',X,lambda a:next(n for n in range(a+1) if sum(range(n+1))>=a))
G='Mixed'
task(G,'How many of a,b,c are distinct?',C,lambda *v:len(set(v)))
task(G,'Difference between largest and smallest of a,b,c.',C,lambda *v:max(v)-min(v))
task(G,'Largest product of two different positions among a,b,c.',C,lambda a,b,c:max(a*b,b*c,c*a))
task(G,'Total of the two largest of a,b,c (including duplicates).',C,lambda *v:sum(sorted(v)[1:]))
task(G,'Evaluate 1 if positive a is a Harshad number (divisible by its decimal digit sum), else 0.',[1,11,12,101,999,512],lambda n:n%sum(digits(n))==0)
task(G,'Repeatedly sum decimal digits of a>=0 until one digit remains, return it.',V,lambda n:0 if n==0 else 1+(n-1)%9)
task(G,'Count digits of a>=0 equal to the single decimal digit b, zero has one zero.',[(0,0),(7,1),(101,1),(111,1),(2020,0),(23456,5)],lambda n,b:str(n).count(str(b)))
task(G,'Compute binomial coefficient a choose b with 0<=b<=a<=18.',[(0,0),(4,0),(4,4),(5,2),(8,3),(18,9)],math.comb)
task(G,'Number of trailing decimal zeros of a factorial, 0<=a<=100. Do not construct the factorial.',[0,4,5,10,25,100],lambda n:len(str(math.factorial(n)))-len(str(math.factorial(n)).rstrip('0')))
task(G,'Count steps for positive a to reach 1 by halving even n, replacing odd n with 3n+1. Inputs reach 1 within 150 steps.',[1,2,3,5,7,27],lambda n:{1:0,2:1,3:7,5:5,7:16,27:111}[n])
assert len(problems)==100
if __name__=="__main__":
    Path("problems.json").write_text(json.dumps(problems,indent=2),encoding="utf-8")
    print(len(problems),sum(len(p['tests']) for p in problems))
