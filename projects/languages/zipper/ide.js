import { DebugSession } from "./debug-session.js?v=20261130-1";
import { BrowserBridge } from "./browser.js?v=20261031-1";
import { algorithmExamples } from "./algorithm-examples.js?v=20261130-1";
import { DEFAULTS, IDE_DEFAULTS, requireValue } from "./types.js?v=20261130-1";
import { connectEditor, readDraft, saveDraft, validFilename, findNext } from "./ide-editor.js?v=20261130-1";
import { elements, renderIDE, renderWatches } from "./ide-view.js?v=20261130-1";

async function mount(root) {
  const response = await fetch(new URL("./ide.html?v=20261130-1", import.meta.url));
  requireValue(response.ok, "Could not load the IDE: HTTP " + response.status);
  root.innerHTML = await response.text();
  const ui = elements(root);
  ui.delay.value = String(IDE_DEFAULTS.delay);
  ui.limit.value = String(DEFAULTS.stepLimit);
  ui.classic.href = new URL("./classic.html", import.meta.url).href;
  for (const example of algorithmExamples) {
    const option = document.createElement("option");
    option.value = example.id;
    option.textContent = example.title;
    option.title = example.description;
    ui.example.append(option);
  }
  ui.source.value = algorithmExamples[0].source;
  const state = { running: false, editing: false, dirty: false, error: "", breakpoint: false,
    token: 0, watchToken: 0, watches: [], lastEntry: null };
  let draftError = "";
  try {
    const draft = readDraft(localStorage);
    if (draft !== null) {
      ui.source.value = draft.source;
      ui.filename.value = draft.filename;
    } else {
      ui.filename.value = "gcd.piz";
    }
  } catch (error) {
    draftError = error.message;
  }
  const bridge = new BrowserBridge(ui.preview, text => {
    session.console.push(text);
    session.console = session.console.slice(-100);
  });
  // Incomplete source remains editable; it is validated only when execution is requested.
  const session = new DebugSession("", { callHost: (name, args, signal) => bridge.call(name, args, signal) });
  const editor = connectEditor(ui, () => {
    state.dirty = true;
    state.error = "";
    persist();
    render();
  });

  function render() {
    renderIDE(ui, session, state, selectEntry, expression => {
      try { addWatch(expression); } catch (error) { report(error); }
    });
    ui.tape.hidden = state.editing;
    ui.tapeEditor.hidden = !state.editing;
  }

  function report(error) {
    state.running = false;
    state.error = error.message ?? String(error);
    render();
  }

  function persist() {
    try {
      saveDraft(localStorage, ui.source.value, ui.filename.value);
      ui.draft.textContent = "Draft saved";
      ui.draft.title = "Source saved locally in this browser; Save .piz exports a file.";
    } catch (error) {
      ui.draft.textContent = "Draft not saved";
      ui.draft.title = error.message;
    }
  }

  function pause() {
    state.running = false;
    state.token += 1;
  }

  function restart() {
    pause();
    session.reset(ui.source.value);
    bridge.reset();
    Object.assign(state, { dirty: false, editing: false, breakpoint: false, error: "", lastEntry: null });
    render();
    void watches();
  }

  function prepare() {
    requireValue(!state.editing, "Apply or cancel the tape edit before continuing.");
    const limit = Number(ui.limit.value);
    requireValue(Number.isInteger(limit) && limit >= 1 && limit <= DEFAULTS.maxStepLimit, "Rewrite limit must be from 1 to 10000.");
    if (state.dirty) {
      restart();
    } else {
      state.error = "";
    }
    session.setStepLimit(limit);
    state.breakpoint = false;
  }

  async function forward() {
    prepare();
    const pending = session.forward();
    render();
    await pending;
    render();
    await watches();
    follow();
  }

  async function run() {
    if (state.running) {
      pause();
      render();
    } else {
      prepare();
      state.running = true;
      const token = ++state.token;
      let batch = 0;
      render();
      while (state.running && state.token === token && session.canForward) {
        if (session.shouldBreak()) {
          state.breakpoint = true;
          break;
        } else {
          const pending = session.forward();
          if (session.machine.status === "waiting") render();
          await pending;
          if (state.token !== token) {
            // A paused pending call must unlock the view when its result arrives.
            render();
            await watches();
            return;
          } else {
            batch += 1;
          }
        }
        if (batch % 8 === 0 || Number(ui.delay.value) > 0) {
          render();
          await new Promise(resolve => setTimeout(resolve, Number(ui.delay.value)));
        } else {
          continue;
        }
      }
      if (state.token === token) {
        state.running = false;
        render();
        await watches();
        follow();
      } else {
        return;
      }
    }
  }

  function selectEntry(index) {
    requireValue(!state.editing && !state.dirty, "Apply/cancel tape edits or Reset source edits before selecting history.");
    session.seek(index);
    pause();
    state.error = "";
    state.breakpoint = false;
    render();
    void watches();
    follow();
  }

  function follow() {
    const mark = ui.tape.querySelector("mark");
    if (mark !== null) {
      ui.tape.scrollTop = mark.offsetTop - ui.tape.offsetTop - 36;
    } else {
      ui.tape.scrollTop = 0;
    }
  }

  async function watches() {
    const token = ++state.watchToken;
    const entry = session.current;
    const expressions = [...state.watches];
    const values = [];
    for (const expression of expressions) values.push(await session.watch(expression));
    if (token === state.watchToken && entry === session.current) {
      renderWatches(ui, expressions, values, index => {
        state.watches.splice(index, 1);
        void watches();
      });
    } else {
      return;
    }
  }

  function addWatch(expression) {
    const text = expression.trim();
    requireValue(text.length > 0 && text.length <= IDE_DEFAULTS.maxWatchLength, "Enter a watch expression of 1–2000 characters.");
    requireValue(state.watches.length < IDE_DEFAULTS.maxWatches, "At most 12 watches can be active.");
    if (!state.watches.includes(text)) {
      state.watches.push(text);
    } else {
      ui.watchInput.value = "";
    }
    ui.watchInput.value = "";
    void watches();
  }

  function load(source, filename) {
    requireValue(source.length <= DEFAULTS.maxTapeLength && !source.includes("\u0000"), "File is too large or contains binary data.");
    requireValue(validFilename(filename), "Invalid program filename.");
    ui.source.value = source;
    ui.filename.value = filename;
    editor.update();
    state.dirty = true;
    persist();
    restart();
  }

  function save() {
    requireValue(validFilename(ui.filename.value), "Use a filename without slashes or control characters.");
    const link = document.createElement("a");
    const url = URL.createObjectURL(new Blob([ui.source.value], { type: "text/plain;charset=utf-8" }));
    link.href = url;
    link.download = ui.filename.value.endsWith(".piz") ? ui.filename.value : ui.filename.value + ".piz";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    persist();
  }

  function on(element, action) {
    element.addEventListener("click", () => Promise.resolve().then(action).catch(report));
  }
  on(ui.run, run);
  on(ui.step, forward);
  on(ui.back, () => selectEntry(session.index - 1));
  on(ui.first, () => selectEntry(0));
  on(ui.latest, () => selectEntry(session.entries.length - 1));
  on(ui.reset, restart);
  on(ui.follow, follow);
  on(ui.save, save);
  on(ui.open, () => { ui.file.value = ""; ui.file.click(); });
  on(ui.load, () => {
    const example = algorithmExamples.find(item => item.id === ui.example.value);
    requireValue(example !== undefined, "Select an existing example.");
    load(example.source, example.id + ".piz");
  });
  on(ui.edit, () => {
    requireValue(session.canBranch, "Cannot branch before a browser effect.");
    ui.tapeSource.value = session.current.snapshot.tape;
    state.editing = true;
    render();
    ui.tapeSource.focus();
  });
  on(ui.apply, () => {
    session.branch(ui.tapeSource.value);
    state.editing = false;
    state.error = "";
    render();
    void watches();
  });
  on(ui.cancel, () => { state.editing = false; state.error = ""; render(); });
  on(ui.find, () => { ui.search.hidden = false; ui.findNext.hidden = false; ui.search.focus(); });
  on(ui.findNext, () => findNext(ui));
  ui.search.addEventListener("keydown", event => {
    if (event.key === "Enter") {
      event.preventDefault();
      try { findNext(ui); } catch (error) { report(error); }
    } else {
      return;
    }
  });
  ui.timeline.addEventListener("input", () => {
    try { selectEntry(Number(ui.timeline.value)); } catch (error) { report(error); }
  });
  ui.breakpoints.addEventListener("change", () => {
    try {
      session.setBreakpoints(ui.breakpoints.value);
      ui.breakpointList.textContent = [...session.breakpoints].map(name => "● " + name).join(" · ");
      state.error = "";
      render();
    } catch (error) { report(error); }
  });
  ui.watchForm.addEventListener("submit", event => {
    event.preventDefault();
    try { addWatch(ui.watchInput.value); } catch (error) { report(error); }
  });
  ui.limit.addEventListener("change", () => {
    try { session.setStepLimit(Number(ui.limit.value)); state.error = ""; render(); } catch (error) { report(error); }
  });
  ui.filename.addEventListener("change", persist);
  ui.file.addEventListener("change", async () => {
    const file = ui.file.files[0];
    if (file === undefined) return;
    try {
      requireValue(file.size <= IDE_DEFAULTS.maxFileBytes, "Program exceeds the 800 KB file limit.");
      load(new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()), file.name);
    } catch (error) { report(error); }
  });
  root.querySelectorAll("[data-panel]").forEach(button => on(button, () => {
    for (const tab of root.querySelectorAll("[data-panel]")) {
      const selected = button === tab;
      tab.setAttribute("aria-selected", String(selected));
      document.getElementById(tab.getAttribute("aria-controls")).hidden = !selected;
    }
  }));
  root.addEventListener("keydown", event => {
    let control = null;
    if (event.key === "F5") control = ui.run;
    else if (event.key === "F10") control = event.shiftKey ? ui.back : ui.step;
    else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") control = ui.save;
    else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") control = ui.find;
    else return;
    event.preventDefault();
    if (!control.disabled) control.click();
  });
  editor.update();
  try { restart(); } catch (error) { state.dirty = true; report(error); }
  if (draftError !== "") report(new Error(draftError));
  root.dispatchEvent(new CustomEvent("zipper-ide-ready", { bubbles: true }));
}

const root = document.getElementById("zipper-ide");
if (root === null) {
  throw new Error("Zipper IDE needs a #zipper-ide element.");
} else {
  mount(root).catch(error => { root.textContent = "Could not open Zipper IDE: " + error.message; });
}
