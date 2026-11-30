import { Zipper } from "./zipper.js?v=20261031-1";
import { GoZipper } from "./go-zipper.js";
import { BrowserBridge } from "./browser.js?v=20261031-1";
import { examples } from "./examples.js?v=20261031-1";
import { DEFAULTS, requireValue } from "./types.js?v=20261031-1";
import { elements, updateLines, updateView } from "./view.js?v=20261031-1";

async function mount(root) {
  const response = await fetch(new URL("./playground.html?v=20261031-1", import.meta.url));
  requireValue(response.ok, `Could not load the editor: HTTP ${response.status}.`);
  root.innerHTML = await response.text();
  const ui = elements(root);
  for (const example of examples) {
    const option = document.createElement("option");
    option.value = example.id;
    option.textContent = example.title;
    ui.example.append(option);
  }
  const interpreterSource = root.querySelector(".zl-footer a");
  interpreterSource.href = new URL("./zipper.js?v=20261031-1", import.meta.url).href;
  ui.delay.value = String(DEFAULTS.delay);
  ui.limit.value = String(DEFAULTS.stepLimit);
  ui.limit.max = String(DEFAULTS.maxStepLimit);
  const state = { running: false, busy: false, loading: false, dirty: false, editing: false, generation: 0, runToken: 0, console: [] };
  const bridge = new BrowserBridge(ui.preview, text => appendConsole(text));
  const callHost = (name, args, signal) => bridge.call(name, args, signal);
  let machine = new Zipper(examples[0].source, { callHost });

  function render() {
    updateView(ui, machine, state);
  }

  function report(error) {
    if (error.name === "AbortError") return;
    state.running = false;
    render();
    ui.status.textContent = "Error";
    ui.status.dataset.status = "error";
    ui.message.textContent = error.message;
  }

  function appendConsole(text) {
    state.console.push(text);
    state.console = state.console.slice(-100);
    ui.console.textContent = state.console.join("\n").slice(-DEFAULTS.maxOutputLength);
    ui.consoleCount.textContent = state.console.length + " messages";
  }

  function clearConsole() {
    state.console = [];
    ui.console.textContent = "";
    ui.consoleCount.textContent = "0 messages";
  }

  async function restart() {
    // A reset must remain available even while the step-limit field is invalid.

    state.generation += 1;
    state.runToken += 1;
    state.running = false;
    state.busy = false;
    bridge.reset();
    clearConsole();
    closeTapeEditor();
    state.loading = machine instanceof GoZipper;
    render();
    try {
      await machine.reset(ui.source.value);
      state.dirty = false;
    } finally {
      state.loading = false;
      render();
    }
  }

  async function loadExample() {
    const example = examples.find(item => item.id === ui.example.value);
    requireValue(example !== undefined, "Choose a listed example.");
    ui.source.value = example.source;
    ui.source.scrollLeft = 0;
    ui.source.scrollTop = 0;
    ui.exampleDescription.textContent = example.description;
    updateLines(ui);
    await restart();
  }

  async function prepare(replay) {
    requireValue(!state.editing, "Apply or cancel tape edits before running.");
    const limit = Number(ui.limit.value);
    requireValue(Number.isInteger(limit) && limit >= 1 && limit <= DEFAULTS.maxStepLimit,
      `Step limit must be a whole number from 1 to ${DEFAULTS.maxStepLimit}.`);
    if (state.dirty || (replay && machine.status === "halted")) {
      await restart();
    }
    await machine.setStepLimit(limit);
  }

  async function step() {
    state.busy = true;
    render();
    try {
      await prepare(false);
      await advance(state.generation);
    } finally {
      state.busy = false;
      render();
    }
  }

  async function advance(generation) {
    state.busy = true;
    const pending = machine.step();
    render();
    try {
      await pending;
    } catch (error) {
      if (generation === state.generation) {
        state.busy = false;
        throw error;
      }
    }
    if (generation === state.generation) {
      state.busy = false;
      render();
    } else {
      return;
    }
  }

  async function run() {
    state.runToken += 1;

    if (state.running) {
      state.running = false;
      render();
    } else {
      state.busy = true;
      render();
      try {
        await prepare(true);
      } catch (error) {
        state.busy = false;
        throw error;
      }
      state.running = true;
      const runToken = state.runToken;
      const generation = state.generation;
      render();
      while (state.running && runToken === state.runToken && generation === state.generation && machine.status === "ready") {
        await advance(generation);
        if (state.running && runToken === state.runToken && machine.status === "ready" && generation === state.generation) {
          await new Promise(resolve => setTimeout(resolve, Number(ui.delay.value)));
        } else {
          break;
        }
      }
      if (runToken === state.runToken && generation === state.generation) {
        state.running = false;
        render();
      } else {
        return;
      }
    }
  }

  function closeTapeEditor() {
    state.editing = false;
    ui.tape.hidden = false;
    ui.tapeEditor.hidden = true;
    render();
  }

  async function switchEngine() {
    state.generation += 1;
    state.runToken += 1;
    state.running = false;
    state.busy = false;
    state.dirty = false;
    machine.pending?.abort();
    machine.dispose?.();
    bridge.reset();
    clearConsole();
    closeTapeEditor();
    state.loading = ui.engine.value === "go";
    render();
    try {
      const options = { callHost, stepLimit: Number(ui.limit.value), onChange: render };
      machine = ui.engine.value === "go" ? await GoZipper.create(ui.source.value, options) : new Zipper(ui.source.value, options);
      interpreterSource.href = ui.engine.value === "go"
        ? "https://github.com/donomii/zipper/tree/main/internal/engine"
        : new URL("./zipper.js?v=20261031-1", import.meta.url).href;
      interpreterSource.toggleAttribute("download", ui.engine.value !== "go");
      ui.engineHelp.textContent = ui.engine.value === "go"
        ? "Independent Go interpreter · WebAssembly in a background worker. Switching interpreters restarts your program and page."
        : "JavaScript interpreter · runs locally in this browser. Switching interpreters restarts your program and page.";
    } catch (error) {
      // Keep the editor usable if the optional WASM build is missing or invalid.
      machine = new Zipper("", { callHost });
      state.dirty = true;
      ui.engine.value = "javascript";
      interpreterSource.href = new URL("./zipper.js?v=20261031-1", import.meta.url).href;
      interpreterSource.setAttribute("download", "");
      ui.engineHelp.textContent = "Go could not load. Your source is preserved; JavaScript is available.";
      throw error;
    } finally {
      state.loading = false;
      render();
    }
  }

  async function changeTape(action) {
    state.busy = true;
    render();
    try { await action(); }
    finally { state.busy = false; render(); }
  }

  function download() {
    const link = document.createElement("a");
    const url = URL.createObjectURL(new Blob([ui.source.value], { type: "text/plain;charset=utf-8" }));
    link.href = url;
    link.download = "program.piz";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function on(button, action) {
    button.addEventListener("click", () => Promise.resolve().then(action).catch(report));
  }

  on(ui.run, run);
  on(ui.step, step);
  on(ui.reset, restart);
  on(ui.load, loadExample);
  on(ui.back, () => changeTape(() => machine.back()));
  on(ui.download, download);
  on(ui.editTape, () => {
    state.editing = true;
    render();
    ui.tapeSource.value = machine.tape;
    ui.tape.hidden = true;
    ui.tapeEditor.hidden = false;
    ui.tapeSource.focus();
  });
  on(ui.cancelTape, closeTapeEditor);
  on(ui.applyTape, async () => {
    await changeTape(() => machine.editTape(ui.tapeSource.value));
    closeTapeEditor();
    render();
  });
  ui.engine.addEventListener("change", () => { void switchEngine().catch(report); });
  ui.limit.addEventListener("change", async () => {
    try {
      await machine.setStepLimit(Number(ui.limit.value));
      render();
    } catch (error) {
      report(error);
    }
  });
  ui.source.addEventListener("input", () => {
    state.dirty = true;
    updateLines(ui);
    render();
  });
  ui.source.addEventListener("scroll", () => { ui.lines.scrollTop = ui.source.scrollTop; });
  ui.source.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      if (state.busy && !state.running) {
        return;
      } else {
        void run().catch(report);
      }
    } else {
      return;
    }
  });
  ui.helpToggle.addEventListener("click", () => {
    ui.guide.open = !ui.guide.open;
    ui.helpToggle.setAttribute("aria-expanded", String(ui.guide.open));
    if (ui.guide.open) ui.guide.scrollIntoView({ block: "start" });
  });
  ui.guide.addEventListener("toggle", () => {
    ui.helpToggle.setAttribute("aria-expanded", String(ui.guide.open));
  });
  // Keep editing comfortable without a framework or an external editor dependency.
  ui.source.addEventListener("keydown", event => {
    if (event.key === "Tab" && !event.shiftKey && !ui.source.readOnly) {
      event.preventDefault();
      ui.source.setRangeText("  ", ui.source.selectionStart, ui.source.selectionEnd, "end");
      ui.source.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
  await loadExample();
  // The containing page may embed its own interpreter with an explicit JS host.
  root.dispatchEvent(new CustomEvent("zipper-ready", { bubbles: true }));
}

const root = document.getElementById("zipper-playground");
if (root === null) {
  throw new Error("Zipper needs a #zipper-playground element.");
} else {
  mount(root).catch(error => {
    root.textContent = "Zipper could not start. " + error.message + " Open this page through a web server, then reload.";
  });
}
