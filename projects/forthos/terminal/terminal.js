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

const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
const encoder = new TextEncoder();
terminal.onData(text => worker.postMessage(encoder.encode(text)));
worker.onmessage = ({ data }) => {
  if (booting) {
    terminal.write("\r\x1b[2K");
    booting = false;
  }
  if (data instanceof Uint8Array) {
    terminal.write(data);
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

