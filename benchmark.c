/* Generate generated.h from examples/energy.json first. Compile this file
   with the same flags for all contenders, e.g. -O3 -mavx2. */
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#ifdef _WIN32
#include <windows.h>
#endif
#include "generated.h"

static int64_t reference(const int16_t *a, size_t n) {
  if (n > 4096 || (n && !a)) return INT64_MIN;
  int64_t acc=0;
  for (size_t i=0;i<n;++i) {
    int64_t x=a[i];
    if (x%2==0) acc+=x*x;
  }
  return acc;
}
static int64_t branchless(const int16_t *a, size_t n) {
  if (n > 4096 || (n && !a)) return INT64_MIN;
  int64_t acc=0;
  for (size_t i=0;i<n;++i) {
    int32_t x=a[i];
    x = (x & 1) ? 0 : x;
    acc+=(uint32_t)(x*x);
  }
  return acc;
}

typedef int64_t (*kernel)(const int16_t *,size_t);
static kernel volatile functions[] = {reference,branchless,noa_run};
static volatile int64_t sink;
static int compare(const void *p,const void *q) {
  double x=*(const double*)p,y=*(const double*)q;
  return (x>y)-(x<y);
}
static double seconds(void) {
#ifdef _WIN32
  LARGE_INTEGER count,frequency;
  QueryPerformanceFrequency(&frequency);
  QueryPerformanceCounter(&count);
  return (double)count.QuadPart/frequency.QuadPart;
#else
  return (double)clock()/CLOCKS_PER_SEC;
#endif
}

int main(void) {
  int16_t a[4096];
  for (size_t i=0;i<4096;++i) a[i]=INT16_MIN;
  if (noa_run(a,4096)!=INT64_C(4398046511104) || noa_run(NULL,0)!=0 ||
      noa_run(NULL,1)!=INT64_MIN || noa_run(a,4097)!=INT64_MIN) return 1;
  uint32_t seed=42;
  for (size_t i=0;i<4096;++i) {
    seed=1664525u*seed+1013904223u;
    a[i]=(int32_t)(seed>>16)-32768;
  }
  for (size_t i=0;i<=4096;i++) {
    int64_t expected=reference(a,i);
    if (expected!=noa_run(a,i) || expected!=branchless(a,i)) return 2;
  }
  puts("All 4097 prefix lengths, extremes and guards passed.");
#ifdef __AVX2__
  puts("AVX2 enabled");
#else
  puts("Portable C");
#endif
  puts("n | C | C branchless | NOA (median ns/call)");
  const size_t sizes[]={8,256,4096};
  for (int s=0;s<3;s++) {
    size_t n=sizes[s];
    double samples[3][9];
    for (int round=-3;round<9;round++) for (int i=0;i<3;i++) {
      int id=(i+round+3)%3;
      int64_t acc=0;
      const int count=s==0?4000000:s==1?500000:40000;
      double begin=seconds();
      for (int k=0;k<count;k++) acc+=functions[id](a,n);
      double elapsed=seconds()-begin;
      sink=acc;
      if (round>=0) samples[id][round]=1e9*elapsed/count;
    }
    printf("%d",(int)n);
    for (int i=0;i<3;i++) {
      qsort(samples[i],9,sizeof(double),compare);
      printf(" | %.2f",samples[i][4]);
    }
    puts("");
  }
  return 0;
}
