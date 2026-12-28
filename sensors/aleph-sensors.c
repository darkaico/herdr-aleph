// aleph-sensors: this Mac's temperatures and fans, once, as one line of JSON.
//
//   {"cpu":41.2,"cpu_avg":39.8,"gpu":38.0,"soc":40.1,"ssd":34.0,"battery":33.2,
//    "fan":{"rpm":0,"fraction":0}}
//
// No sudo. Temperatures come from IOKit's HID sensor services (usage page 0xff00,
// usage 5); the CPU from the SMC's per-core diodes when it answers (the HID CPU
// sensors read about ten degrees lower), and fans from the SMC. Every source is
// optional: a missing reading is null, never an error.
//
// Build: cc -O2 -o aleph-sensors aleph-sensors.c -framework IOKit -framework CoreFoundation

#include <CoreFoundation/CoreFoundation.h>
#include <ctype.h>
#include <IOKit/IOKitLib.h>
#include <math.h>
#include <stdio.h>
#include <string.h>

// ---- HID temperature sensors (private but long-stable API) -----------------

typedef struct __IOHIDEventSystemClient *IOHIDEventSystemClientRef;
typedef struct __IOHIDServiceClient *IOHIDServiceClientRef;
typedef struct __IOHIDEvent *IOHIDEventRef;

extern IOHIDEventSystemClientRef IOHIDEventSystemClientCreate(CFAllocatorRef);
extern void IOHIDEventSystemClientSetMatching(IOHIDEventSystemClientRef, CFDictionaryRef);
extern CFArrayRef IOHIDEventSystemClientCopyServices(IOHIDEventSystemClientRef);
extern CFTypeRef IOHIDServiceClientCopyProperty(IOHIDServiceClientRef, CFStringRef);
extern IOHIDEventRef IOHIDServiceClientCopyEvent(IOHIDServiceClientRef, int64_t, int32_t, int64_t);
extern double IOHIDEventGetFloatValue(IOHIDEventRef, int32_t);

#define EVENT_TEMPERATURE 15

typedef struct {
  double max, sum;
  int n;
} Group;

static void add(Group *g, double v) {
  if (v < -40 || v > 150) return; // waking sensors answer garbage
  g->max = g->n ? fmax(g->max, v) : v;
  g->sum += v;
  g->n++;
}

static Group cpu, gpu, soc, ssd, battery;

// "PMU tp0s" → CPU, "PMU tg1h" → GPU, "PMU tdie3" → SoC, "NAND CH0 temp" → SSD,
// "gas gauge battery" → battery. Everything else (tdev*, tcal) says nothing reliable.
static Group *classify(const char *raw) {
  char name[128];
  size_t i = 0;
  for (; raw[i] && i < sizeof name - 1; i++) name[i] = (char)tolower((unsigned char)raw[i]);
  name[i] = 0;
  const char *s = strncmp(name, "pmu ", 4) == 0 ? name + 4 : name;
  if (strstr(s, "battery") || strncmp(s, "gas gauge", 9) == 0) return &battery;
  if (strstr(s, "nand") || strstr(s, "ssd")) return &ssd;
  if (strcmp(s, "tcal") == 0) return NULL;
  if (s[0] == 't' && s[1] == 'g' && s[2] >= '0' && s[2] <= '9') return &gpu;
  if (s[0] == 't' && s[1] == 'p' && s[2] >= '0' && s[2] <= '9') return &cpu;
  if (strncmp(s, "tdie", 4) == 0) return &soc;
  return NULL;
}

static void read_hid(int skip_cpu) {
  IOHIDEventSystemClientRef client = IOHIDEventSystemClientCreate(kCFAllocatorDefault);
  if (!client) return;
  int page = 0xff00, usage = 5;
  CFNumberRef p = CFNumberCreate(NULL, kCFNumberIntType, &page);
  CFNumberRef u = CFNumberCreate(NULL, kCFNumberIntType, &usage);
  const void *keys[] = {CFSTR("PrimaryUsagePage"), CFSTR("PrimaryUsage")};
  const void *vals[] = {p, u};
  CFDictionaryRef match = CFDictionaryCreate(NULL, keys, vals, 2, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
  IOHIDEventSystemClientSetMatching(client, match);
  CFRelease(match);
  CFRelease(p);
  CFRelease(u);

  CFArrayRef services = IOHIDEventSystemClientCopyServices(client);
  if (services) {
    for (CFIndex i = 0; i < CFArrayGetCount(services); i++) {
      IOHIDServiceClientRef svc = (IOHIDServiceClientRef)CFArrayGetValueAtIndex(services, i);
      CFStringRef product = IOHIDServiceClientCopyProperty(svc, CFSTR("Product"));
      if (!product) continue;
      char name[128];
      Boolean ok = CFStringGetCString(product, name, sizeof name, kCFStringEncodingUTF8);
      CFRelease(product);
      if (!ok) continue;
      Group *g = classify(name);
      if (!g || (skip_cpu && g == &cpu)) continue;
      IOHIDEventRef ev = IOHIDServiceClientCopyEvent(svc, EVENT_TEMPERATURE, 0, 0);
      if (!ev) continue;
      add(g, IOHIDEventGetFloatValue(ev, EVENT_TEMPERATURE << 16));
      CFRelease(ev);
    }
    CFRelease(services);
  }
  CFRelease(client);
}

// ---- SMC ---------------------------------------------------------------------

typedef struct {
  uint8_t major, minor, build, reserved;
  uint16_t release;
} SMCVersion;
typedef struct {
  uint16_t version, length;
  uint32_t cpu, gpu, mem;
} SMCPLimit;
typedef struct {
  uint32_t size, type;
  uint8_t attributes;
} SMCKeyInfo;
typedef struct {
  uint32_t key;
  SMCVersion version;
  SMCPLimit plimit;
  SMCKeyInfo info;
  uint8_t result, status, data8;
  uint32_t data32;
  uint8_t bytes[32];
} SMCKeyData; // the kernel copies this verbatim: 80 bytes

_Static_assert(sizeof(SMCKeyData) == 80, "SMC struct layout");

static io_connect_t smc;

static uint32_t fourcc(const char *s) {
  return ((uint32_t)s[0] << 24) | ((uint32_t)s[1] << 16) | ((uint32_t)s[2] << 8) | (uint32_t)s[3];
}

static int smc_call(SMCKeyData *in, SMCKeyData *out) {
  size_t size = sizeof *out;
  memset(out, 0, sizeof *out);
  return IOConnectCallStructMethod(smc, 2, in, sizeof *in, out, &size) == kIOReturnSuccess && out->result == 0;
}

// A key as a number, whatever numeric type the SMC keeps it in. NAN when absent.
static double smc_read(const char *key) {
  SMCKeyData in = {0}, info, val;
  in.key = fourcc(key);
  in.data8 = 9; // read key info
  if (!smc_call(&in, &info)) return NAN;
  in.info = info.info;
  in.data8 = 5; // read bytes
  if (!smc_call(&in, &val)) return NAN;
  const uint8_t *b = val.bytes;
  uint32_t type = info.info.type, size = info.info.size;
  if (type == fourcc("flt ") && size == 4) {
    float f;
    memcpy(&f, b, 4); // little-endian, as the host
    return f;
  }
  if (type == fourcc("sp78") && size == 2) return (int16_t)((b[0] << 8) | b[1]) / 256.0;
  if (type == fourcc("ui8 ") && size == 1) return b[0];
  if (type == fourcc("ui16") && size == 2) return (b[0] << 8) | b[1];
  if (type == fourcc("ui32") && size == 4) return ((uint32_t)b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3];
  return NAN;
}

static int smc_open(void) {
  io_service_t svc = IOServiceGetMatchingService(kIOMainPortDefault, IOServiceMatching("AppleSMC"));
  if (!svc) return 0;
  kern_return_t r = IOServiceOpen(svc, mach_task_self(), 0, &smc);
  IOObjectRelease(svc);
  return r == KERN_SUCCESS;
}

// Per-core CPU diodes across M-series chips; each machine answers a subset.
static const char *CPU_KEYS[] = {"Tp01", "Tp05", "Tp09", "Tp0D", "Tp0H", "Tp0L", "Tp0P", "Tp0X",
                                 "Tp0b", "Tp0f", "Tp0j", "Tp0T", "Tp1h", "Tp1l", "Tp1p", "Tp1t"};

static void read_smc_cpu(void) {
  for (size_t i = 0; i < sizeof CPU_KEYS / sizeof *CPU_KEYS; i++) {
    double v = smc_read(CPU_KEYS[i]);
    if (!isnan(v) && v >= 1) add(&cpu, v); // absent diodes answer 0
  }
}

// The hardest-working fan: highest share of its maximum. rpm < 0 means no fans.
static void read_fan(double *rpm, double *fraction) {
  *rpm = -1;
  *fraction = 0;
  double n = smc_read("FNum");
  if (isnan(n)) return;
  for (int i = 0; i < (int)fmin(n, 16); i++) {
    char ac[5], mx[5];
    snprintf(ac, sizeof ac, "F%dAc", i);
    snprintf(mx, sizeof mx, "F%dMx", i);
    double a = smc_read(ac), m = smc_read(mx);
    if (isnan(a) || isnan(m) || m <= 0) continue;
    double f = fmin(fmax(a / m, 0), 1);
    if (*rpm < 0 || f > *fraction) {
      *rpm = a;
      *fraction = f;
    }
  }
}

// ---- output ------------------------------------------------------------------

static void field(const char *name, const Group *g, int avg) {
  if (!g->n) printf("\"%s\":null,", name);
  else printf("\"%s\":%.1f,", name, avg ? g->sum / g->n : g->max);
}

int wifi(const char *name);

int main(int argc, char **argv) {
  if (argc > 1 && strcmp(argv[1], "--version") == 0) {
    puts("aleph-sensors 0.1.0");
    return 0;
  }
  if (argc > 1 && !strcmp(argv[1], "--wifi")) return wifi(argc > 2 ? argv[2] : NULL);
  int have_smc = smc_open();
  if (have_smc) read_smc_cpu();
  read_hid(cpu.n > 0);
  double rpm = -1, fraction = 0;
  if (have_smc) {
    read_fan(&rpm, &fraction);
    IOServiceClose(smc);
  }
  printf("{");
  field("cpu", &cpu, 0);
  field("cpu_avg", &cpu, 1);
  field("gpu", &gpu, 0);
  field("soc", &soc, 0);
  field("ssd", &ssd, 0);
  field("battery", &battery, 0);
  if (rpm < 0) printf("\"fan\":null}\n");
  else printf("\"fan\":{\"rpm\":%.0f,\"fraction\":%.3f}}\n", rpm, fraction);
  return 0;
}
