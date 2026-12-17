import { loadAsset, openDisk } from "./disk.js";

const keys = [];
let front = 0;
let keyOffset = 0;
self.onmessage = ({ data }) => {
  if (data instanceof Uint8Array && data.length) keys.push(data);
};

// Reuse one channel to yield between batches without the nested-timer delay.
const turns = new MessageChannel();
let resume;
turns.port1.onmessage = () => resume();
function yieldToWorker() {
  return new Promise(resolve => {
    resume = resolve;
    turns.port2.postMessage(0);
  });
}

function deliverKeys(machine) {
  while (front < keys.length) {
    const chunk = keys[front];
    const accepted = machine.muk_browser_key(chunk[keyOffset]);
    if (accepted === 0) break;
    if (accepted < 0) throw new Error("Keyboard delivery failed.");
    if (++keyOffset === chunk.length) {
      front++;
      keyOffset = 0;
    }
  }
  if (front) {
    keys.splice(0, front);
    front = 0;
  }
}

async function boot(disk) {
  const wasm = await loadAsset("muk.wasm");
  // The sync handle excludes other writers. Read the small volume once so
  // guest metadata scans stay in memory, while every write goes through to disk.
  const volume = new Uint8Array(disk.getSize());
  for (let offset = 0; offset < volume.length;) {
    const count = disk.read(volume.subarray(offset), { at: offset });
    if (count === 0) throw new Error("Short read loading the stored root disk at " + offset);
    offset += count;
  }
  let machine;
  const halted = Symbol("halted");
  const span = (pointer, bytes) => new Uint8Array(machine.memory.buffer, pointer >>> 0, bytes);
  const { instance } = await WebAssembly.instantiateStreaming(wasm, { browser: {
    halt() { throw halted; },
    terminal(pointer, length) {
      const output = span(pointer, length).slice();
      postMessage(output, [output.buffer]);
    },
    read_sector(index, pointer) {
      const offset = (index >>> 0) * 512;
      if (offset + 512 > volume.length) return 0;
      span(pointer, 512).set(volume.subarray(offset, offset + 512));
      return 1;
    },
    write_sector(index, pointer) {
      const offset = (index >>> 0) * 512;
      if (offset + 512 > volume.length) return 0;
      const bytes = span(pointer, 512);
      if (disk.write(bytes, { at: offset }) !== 512) throw new Error("Short write to root disk sector " + index);
      disk.flush();
      volume.set(bytes, offset);
      return 1;
    },
    display_present(pointer, width, height) {
      const bytes = (width >>> 0) * (height >>> 0) * 4;
      const pixels = span(pointer, bytes).slice();
      postMessage({ type: "display", width: width >>> 0, height: height >>> 0, pixels }, [pixels.buffer]);
      return 1;
    },
    audio_play(pointer, bytes, rate, channels) {
      const pcm = span(pointer, bytes >>> 0).slice();
      postMessage({ type: "audio", pcm, rate: rate >>> 0, channels: channels >>> 0 }, [pcm.buffer]);
      return 1;
    },
    rng_u32() {
      return crypto.getRandomValues(new Uint32Array(1))[0];
    },
  } });
  machine = instance.exports;
  if (machine.muk_browser_boot(volume.length / 512) !== 0) {
    throw new Error("Native Forth boot rejected the disk geometry.");
  }
  const started = performance.now();
  for (;;) {
    const deadline = performance.now() + 9;
    let status;
    do {
      deliverKeys(machine);
      try {
        status = machine.muk_browser_step(Math.floor((performance.now() - started) / 10));
      } catch (error) {
        if (error === halted) return 2;
        throw error;
      }
    } while (status === 0 && performance.now() < deadline);
    if (status < 0) throw new Error("Native Forth execution failed.");
    if (status >= 2) return status;
    // A busy guest yields through a queued task. Timers in background tabs can
    // be throttled for seconds even when the machine has runnable work.
    if (status === 1) {
      await new Promise(resolve => setTimeout(resolve, 8));
    } else {
      await yieldToWorker();
    }
  }
}

async function run() {
  await navigator.locks.request("forthos-root", { ifAvailable: true }, async lock => {
    if (!lock) throw new Error("The disk is open in another tab. Close it and reload.");
    const disk = await openDisk().catch(error => {
      throw new Error("Cannot open the persistent root disk in this browser profile: " + error.message);
    });
    try {
      while (await boot(disk) === 3) await yieldToWorker();
    } finally {
      disk.close();
    }
  });
}

run().then(() => postMessage("ForthOS halted."),
  error => postMessage("ForthOS stopped: " + error.message));

