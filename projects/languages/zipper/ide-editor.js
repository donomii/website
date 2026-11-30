import { highlight } from "./ide-inspect.js?v=20261130-1";
import { DEFAULTS, IDE_DEFAULTS, requireValue } from "./types.js?v=20261130-1";

export function readDraft(storage) {
  const text = storage.getItem(IDE_DEFAULTS.draftKey);
  if (text === null) {
    return null;
  } else {
    const draft = JSON.parse(text);
    requireValue(draft?.version === 1 && typeof draft.source === "string" &&
      draft.source.length <= DEFAULTS.maxTapeLength && typeof draft.filename === "string" &&
      validFilename(draft.filename), "Saved draft is invalid; it has not been changed.");
    return draft;
  }
}

export function validFilename(name) {
  return name.length > 0 && name.length <= 180 && !/[/\\\u0000-\u001f]/.test(name);
}

export function saveDraft(storage, source, filename) {
  requireValue(source.length <= DEFAULTS.maxTapeLength, "Source exceeds the tape size limit.");
  requireValue(validFilename(filename), "Filename must be a simple name without slashes or control characters.");
  storage.setItem(IDE_DEFAULTS.draftKey, JSON.stringify({ version: 1, source, filename }));
}

export function connectEditor(ui, changed) {
  const update = () => {
    ui.highlight.innerHTML = highlight(ui.source.value) + "\n";
    ui.lines.textContent = ui.source.value.split("\n").map((_, index) => index + 1).join("\n");
    position();
    sync();
  };
  const sync = () => {
    ui.highlight.scrollTop = ui.source.scrollTop;
    ui.highlight.scrollLeft = ui.source.scrollLeft;
    ui.lines.scrollTop = ui.source.scrollTop;
  };
  const position = () => {
    const before = ui.source.value.slice(0, ui.source.selectionStart);
    ui.caret.textContent = "Ln " + before.split("\n").length + ", Col " + (before.length - before.lastIndexOf("\n"));
  };
  ui.source.addEventListener("input", () => { update(); changed(); });
  ui.source.addEventListener("scroll", sync);
  for (const event of ["click", "keyup", "select"]) ui.source.addEventListener(event, position);
  ui.source.addEventListener("keydown", event => {
    if (event.key === "Tab" && !ui.source.readOnly) {
      event.preventDefault();
      const start = ui.source.selectionStart;
      const end = ui.source.selectionEnd;
      if (start === end && !event.shiftKey) {
        ui.source.setRangeText("  ", start, end, "end");
      } else {
        const line = ui.source.value.lastIndexOf("\n", start - 1) + 1;
        const original = ui.source.value.slice(line, end);
        const replacement = original.split("\n").map(text => event.shiftKey ? text.replace(/^ {1,2}/, "") : "  " + text).join("\n");
        ui.source.setRangeText(replacement, line, end, "select");
      }
      update();
      changed();
    } else if (event.key === "Enter" && !event.ctrlKey && !event.metaKey && !ui.source.readOnly) {
      event.preventDefault();
      const start = ui.source.selectionStart;
      const line = ui.source.value.slice(ui.source.value.lastIndexOf("\n", start - 1) + 1, start);
      ui.source.setRangeText("\n" + (line.match(/^\s*/)?.[0] ?? ""), start, ui.source.selectionEnd, "end");
      update();
      changed();
    } else {
      return;
    }
  });
  return { update, position };
}

export function findNext(ui) {
  const query = ui.search.value;
  requireValue(query.length > 0, "Enter text to find.");
  const source = ui.source.value;
  const from = ui.source.selectionEnd;
  const position = source.indexOf(query, from) >= 0 ? source.indexOf(query, from) : source.indexOf(query);
  requireValue(position >= 0, "No match for " + query + ".");
  ui.source.focus();
  ui.source.setSelectionRange(position, position + query.length);
  const lines = source.slice(0, position).split("\n").length - 1;
  ui.source.scrollTop = Math.max(0, lines * parseFloat(getComputedStyle(ui.source).lineHeight) - 40);
  ui.source.dispatchEvent(new Event("scroll"));
}
