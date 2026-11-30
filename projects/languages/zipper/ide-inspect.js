import { stringEnd, blockContent } from "./syntax.js?v=20261031-1";
import { readValue, valueText } from "./values.js?v=20261031-1";

export function changedRegion(before, after) {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start += 1;
  let left = before.length;
  let right = after.length;
  while (left > start && right > start && before[left - 1] === after[right - 1]) { left -= 1; right -= 1; }
  return { start, removed: before.slice(start, left), added: after.slice(start, right) };
}

/** Escape all source before adding presentation markup. */
export function escapeHTML(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function highlight(source) {
  return source.split(/("(?:\\.|[^"\\])*"|[-+]?\b\d+(?:\.\d+)?\b|\b(?:define|def|seq|emit|let|if|scope|value|true|false|null|undefined)\b)/g)
    .map(token => {
      const type = token.startsWith('"') ? "string" : /^[+-]?\d/.test(token) ? "number" :
        /^(define|def|seq|emit|let|if|scope|value|true|false|null|undefined)$/.test(token) ? "keyword" : "";
      return type === "" ? escapeHTML(token) : '<span class="zi-' + type + '">' + escapeHTML(token) + "</span>";
    }).join("");
}

/** Display formatting never changes the editable tape or its execution offsets. */
export function tapeHTML(tape, next) {
  let result = "";
  let depth = 0;
  let position = 0;
  let lineStart = true;
  const append = text => {
    if (lineStart) {
      result += "  ".repeat(Math.min(depth, 20));
      lineStart = false;
    } else {
      result += "";
    }
    result += text;
  };
  while (position < tape.length) {
    if (position === next?.start) append('<mark id="zi-active-call">');
    const char = tape[position];
    if (char === '"') {
      let end;
      try { end = stringEnd(tape, position); } catch { end = tape.length; }
      append('<span class="zi-string">' + escapeHTML(tape.slice(position, end)) + "</span>");
      position = end;
    } else if (char === "(" || char === "{") {
      append(char);
      depth += 1;
      position += 1;
    } else if (char === ")" || char === "}") {
      depth = Math.max(0, depth - 1);
      append(char);
      position += 1;
    } else if (char === "\n" && lineStart) {
      position += 1;
    } else if (char === "," || char === "\n") {
      append(char === "," ? "," : "");
      result += "\n";
      lineStart = true;
      position += 1;
    } else if (char === "▮") {
      append('<span class="zi-cursor">▮</span>');
      position += 1;
    } else if (lineStart && /\s/.test(char)) {
      position += 1;
    } else {
      append(escapeHTML(char));
      position += 1;
    }
    if (position === next?.end) append("</mark>");
  }
  return result;
}

export function bindingRows(environment) {
  return [...environment].map(([name, definition]) => {
    const params = definition.args.slice(1, -2).map(item => item.trim());
    const body = blockContent(definition.args.at(-2), "q").trim();
    let value;
    try { value = valueText(readValue(body)); } catch { value = body; }
    return { name, params, value, kind: params.length > 0 ? "function" : "binding" };
  });
}
