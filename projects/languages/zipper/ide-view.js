import { tapeHTML, bindingRows, changedRegion, highlight } from "./ide-inspect.js?v=20261130-1";

export function elements(root) {
  return Object.fromEntries([...root.querySelectorAll("[id]")].map(element =>
    [element.id.replace("zi-", "").replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()), element]));
}

function node(tag, text, className = "") {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = className;
  return element;
}

export function renderIDE(ui, session, state, selectEntry, addWatch) {
  const entry = session.current;
  const snapshot = entry.snapshot;
  const locked = state.running || session.busy || state.editing;
  ui.status.textContent = state.error ? "Error" : state.dirty ? "Edited" : session.busy ? "Waiting" :
    state.running ? "Running" : state.breakpoint ? "Breakpoint" : session.historical ? "History" :
      ({ ready: "Ready", halted: "Finished", error: "Error", limit: "Limit" }[session.machine.status] ?? "Ready");
  ui.status.dataset.error = String(Boolean(state.error) || snapshot.status === "error");
  ui.run.textContent = state.running ? "Pause" : "Run";
  ui.run.disabled = state.editing || (!state.running && session.busy);
  ui.back.disabled = locked || state.dirty || !session.canBack;
  ui.step.disabled = locked || (!state.dirty && !session.canForward);
  ui.first.disabled = ui.back.disabled;
  ui.latest.disabled = locked || state.dirty || !session.historical;
  ui.timeline.disabled = locked || state.dirty || session.entries.length < 2;
  ui.timeline.max = String(session.entries.length - 1);
  ui.timeline.value = String(session.index);
  ui.position.textContent = entry.id + " / " + session.entries.at(-1).id;
  ui.branch.textContent = "Branch " + entry.branch;
  ui.edit.disabled = locked || state.dirty || !session.canBranch;
  ui.edit.title = session.canBranch ? "Edit this recorded state and create a branch" : "Cannot branch before an executed browser effect; return to Latest or Reset";
  for (const control of [ui.source, ui.filename]) control.readOnly = locked;
  for (const control of [ui.open, ui.load, ui.example, ui.breakpoints, ui.limit]) control.disabled = locked;
  ui.count.textContent = snapshot.steps + " rewrites";
  ui.next.textContent = session.next === null ? "No call remaining" : "Next: " + session.next.name + "(…)";
  ui.message.textContent = state.error || (state.dirty ? "Source changed; Run or Forward starts a new execution." :
    state.breakpoint ? "Paused before " + session.next?.name + "(…)." : snapshot.message);
  ui.mode.textContent = session.historical ? "Recorded state · browser remains at latest" : "Current execution";
  ui.retained.textContent = session.entries.length + " states · first #" + session.entries[0].id;
  ui.output.textContent = snapshot.output;
  ui.console.textContent = entry.console.join("\n");
  ui.liveState.textContent = session.historical ? "Latest browser state · history does not undo browser effects" : "Latest browser state";
  if (state.lastEntry !== entry) {
    ui.tape.innerHTML = tapeHTML(snapshot.tape, session.next);
    renderBindings(ui, session, addWatch);
    renderDiff(ui, session);
    state.lastEntry = entry;
  } else {
    ui.tape.hidden = state.editing;
  }
  renderHistory(ui, session, selectEntry, state.editing || state.dirty);
}

function renderBindings(ui, session, addWatch) {
  let rows;
  try { rows = bindingRows(session.bindings); } catch { rows = []; }
  ui.bindingCount.textContent = rows.length;
  ui.bindings.replaceChildren(...rows.map(row => {
    const button = node("button", "", "zi-binding");
    button.type = "button";
    button.title = row.name + "(" + row.params.join(", ") + ") = " + row.value +
      (row.params.length === 0 ? "\nClick to watch this binding." : "\nFunction definition.");
    button.append(node("span", row.name), node("span", row.value));
    button.disabled = row.params.length > 0;
    button.addEventListener("click", () => addWatch(row.name + "()"));
    return button;
  }));
}

function renderDiff(ui, session) {
  const before = session.entries[session.index - 1]?.snapshot.tape ?? session.current.snapshot.tape;
  const diff = changedRegion(before, session.current.snapshot.tape);
  ui.before.innerHTML = highlight(diff.removed || "∅");
  ui.after.innerHTML = highlight(diff.added || "∅");
}

function renderHistory(ui, session, selectEntry, locked) {
  const fragment = document.createDocumentFragment();
  // Render a window around the selected state; the slider reaches the full retained trace.
  const start = Math.max(0, Math.min(session.index - 50, session.entries.length - 120));
  for (let index = start; index < Math.min(start + 120, session.entries.length); index += 1) {
    const entry = session.entries[index];
    const item = document.createElement("li");
    const button = node("button", "");
    button.type = "button";
    button.setAttribute("aria-current", String(index === session.index));
    button.title = "Restore recorded state #" + entry.id + ". This does not execute code.";
    button.append(node("span", String(entry.id).padStart(4, "0")), node("span", entry.cause));
    if (entry.effect) {
      button.append(node("span", "browser effect", "zi-effect"));
    } else {
      button.dataset.pure = "true";
    }
    button.disabled = session.busy || locked;
    button.addEventListener("click", () => selectEntry(index));
    item.append(button);
    fragment.append(item);
  }
  ui.history.replaceChildren(fragment);
  const active = ui.history.querySelector('[aria-current="true"]');
  if (active !== null) {
    ui.history.scrollTop = active.offsetTop - ui.history.offsetTop - ui.history.clientHeight / 2;
  } else {
    ui.history.scrollTop = 0;
  }
}

export function renderWatches(ui, expressions, values, remove) {
  ui.watches.replaceChildren(...expressions.map((expression, index) => {
    const row = node("div", "", "zi-watch");
    const header = node("header", "");
    const button = node("button", "×");
    button.title = "Remove watch " + expression;
    button.setAttribute("aria-label", button.title);
    button.addEventListener("click", () => remove(index));
    header.append(node("code", expression), button);
    row.append(header, node("output", values[index] ?? "…"));
    return row;
  }));
}
