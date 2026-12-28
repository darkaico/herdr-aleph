export class Wifi {
  history = [];
  metadataAt = -Infinity;
  sampledAt = -Infinity;
  generation = 0;

  async poll({ exec, now, sensorsBin }, traffic = true) {
    const stale = now() - this.sampledAt > 6000;
    const full = now() - this.metadataAt >= 5000 || (this.info?.device && stale);
    const device = this.info?.device;
    const sample = now() - this.sampledAt >= 2000;
    if (this.busy || (!full && (!traffic || !device || !sample))) return false;
    this.busy = true;
    try {
      const r = await exec(sensorsBin, full ? ["--wifi"] : ["--wifi", device], { timeout: 3000 });
      const data = r.code === 0 && JSON.parse(r.stdout);
      const time = now();
      if (full) {
        this.metadataAt = time;
        if (!["Off", "Disconnected", "Connected"].includes(data.state)) throw Error();
        if (data.device !== device || data.ssid !== this.info?.ssid || (stale && !data.ssid)) {
          this.reset();
        }
        this.info = data;
      }
      if (this.info.device && (sample || !this.previous)) {
        const { rx, tx } = data;
        if (![rx, tx].every(n => Number.isSafeInteger(n) && n >= 0)) throw Error();
        const prev = this.previous;
        const elapsed = time - this.sampledAt;
        if (prev && rx >= prev.rx && tx >= prev.tx && elapsed > 0 && elapsed <= 6000) {
          this.history = this.history.filter(p => time - p.time < 60000);
          this.history.push({ time, down: (rx - prev.rx) / elapsed * .008, up: (tx - prev.tx) / elapsed * .008 });
        } else this.history = [];
        this.previous = data;
        this.sampledAt = time;
      }
    } catch {
      this.info = null;
      this.metadataAt = now();
      this.reset();
    } finally {
      this.busy = false;
    }
    return true;
  }

  reset() {
    this.generation++;
    this.history = [];
    this.previous = this.result = null;
    this.failed = false;
  }

  async test({ exec, now }) {
    const device = this.info?.device;
    if (!device || this.running) return;
    const generation = this.generation;
    this.running = true;
    this.failed = false;
    try {
      const r = await exec("/usr/bin/networkQuality", ["-c", "-I", device, "-M", "30"], { timeout: 35000 });
      const { dl_throughput: down, ul_throughput: up, base_rtt: latency } = JSON.parse(r.stdout);
      if (r.code !== 0 || ![down, up].every(n => Number.isFinite(n) && n > 0)) throw Error();
      if (generation !== this.generation) return;
      this.result = { down: down / 1e6, up: up / 1e6, time: now() };
      if (Number.isFinite(latency) && latency >= 0) this.result.latency = Math.round(latency);
    } catch {
      if (generation === this.generation) this.failed = true;
    } finally {
      this.running = false;
    }
  }
}
