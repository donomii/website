import { Terminal } from "./xterm.js";
import { FitAddon } from "./addon-fit.js";

const surface = document.getElementById("terminal");
const terminal = new Terminal({
  convertEol: true, cursorBlink: true, screenReaderMode: true,
  theme: { background: "#15191c", foreground: "#e3e8e4", cursor: "#b4d4b8" },
  fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 15,
});
const fit = new FitAddon();
terminal.loadAddon(fit);
terminal.open(surface);
new ResizeObserver(() => fit.fit()).observe(surface);
fit.fit();
terminal.focus();
terminal.write("Booting ForthOS…");
let booting = true;

const canvas = document.getElementById("display");
const ctx = canvas.getContext("2d");
let audioCtx = null;
let nextAudioTime = 0;

function presentDisplay(width, height, pixels) {
  if (canvas.hidden) {
    canvas.hidden = false;
    fit.fit();
  }
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), width, height), 0, 0);
}

function playAudio(pcm, rate, channels) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  if (!audioCtx) audioCtx = new Ctx({ sampleRate: rate });
  if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  const samples = new Int16Array(pcm.buffer);
  const frames = Math.floor(samples.length / channels);
  if (frames <= 0) return;
  const buffer = audioCtx.createBuffer(channels, frames, rate);
  for (let ch = 0; ch < channels; ch++) {
    const out = buffer.getChannelData(ch);
    for (let i = 0; i < frames; i++) out[i] = samples[i * channels + ch] / 32768;
  }
  const src = audioCtx.createBufferSource();
  src.buffer = buffer;
  src.connect(audioCtx.destination);
  const startAt = Math.max(audioCtx.currentTime, nextAudioTime);
  src.start(startAt);
  nextAudioTime = startAt + buffer.duration;
}

const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
const encoder = new TextEncoder();
terminal.onData(text => {
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  worker.postMessage(encoder.encode(text));
});
worker.onmessage = ({ data }) => {
  if (booting) {
    terminal.write("\r\x1b[2K");
    booting = false;
  }
  if (data instanceof Uint8Array) {
    terminal.write(data);
  } else if (data && typeof data === "object" && data.type === "display") {
    presentDisplay(data.width, data.height, data.pixels);
  } else if (data && typeof data === "object" && data.type === "audio") {
    playAudio(data.pcm, data.rate, data.channels);
  } else {
    terminal.writeln("\r\n" + data);
    terminal.options.disableStdin = true;
    worker.terminate();
  }
};
worker.onerror = event => {
  terminal.writeln("\r\nForthOS worker failed: " + event.message);
  terminal.options.disableStdin = true;
  worker.terminate();
};

