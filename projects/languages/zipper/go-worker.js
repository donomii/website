// The Go interpreter owns its parser, reductions and history inside this worker.
// Only canonical tape values cross the host-call boundary; source is never eval'd.
const ready = (async () => {
  importScripts("./wasm/wasm_exec.js");
  const go = new Go();
  const response = await fetch(new URL("./wasm/zipper.wasm", self.location));
  if (!response.ok) throw new Error(`Could not load Go WebAssembly: HTTP ${response.status}.`);
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), go.importObject);
  // Go registers zipperGo before parking its main goroutine. Its run promise
  // intentionally remains pending for the lifetime of this worker.
  void go.run(instance).catch(error => {
    self.postMessage({ fatal: error.message });
  });
  if (typeof self.zipperGo !== "function") throw new Error("Go WebAssembly did not expose its interpreter.");
})();

// Attach the handler immediately so startup failures cannot become unhandled
// rejections before the first command arrives.
ready.catch(() => {});
self.onmessage = async ({ data }) => {
  try {
    await ready;
    const result = JSON.parse(self.zipperGo(JSON.stringify(data.command)));
    self.postMessage({ sequence: data.sequence, result });
  } catch (error) {
    self.postMessage({ sequence: data.sequence, failure: error.message });
  }
};
