/* forthos-embed.js -- Webpage UI and browser device services (terminal, canvas, audio, files).
 * Basic browser JavaScript only; zero Node, npm, or external dependencies. */
(function (global) {
  "use strict";

  function encodeKeyEvent(ev) {
    if (ev.ctrlKey && !ev.altKey && !ev.metaKey) {
      if (ev.key === "\\" || ev.key === "Backslash") return [28];
      if (ev.key.length === 1) {
        var code = ev.key.toUpperCase().charCodeAt(0);
        if (code >= 64 && code <= 95) return [code - 64];
      }
    }
    if ((ev.ctrlKey && ev.altKey && (ev.key === "Backspace" || ev.key === "Delete")) ||
        (ev.ctrlKey && ev.shiftKey && ev.key === "Escape")) {
      return [28];
    }
    var map = {
      Enter: [13],
      Backspace: [8],
      Tab: [9],
      Escape: [27],
      ArrowUp: [27, 91, 65],
      ArrowDown: [27, 91, 66],
      ArrowRight: [27, 91, 67],
      ArrowLeft: [27, 91, 68],
      Home: [27, 91, 72],
      End: [27, 91, 70],
      Delete: [27, 91, 51, 126]
    };
    if (map[ev.key]) return map[ev.key];
    if (ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      var enc = new global.TextEncoder();
      return Array.from(enc.encode(ev.key));
    }
    return null;
  }

  function createAudioService() {
    var ctx = null;
    var enabled = true;
    var nextTime = 0;

    function unlock() {
      if (!enabled) return;
      var AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;
      if (!ctx) ctx = new AudioCtx();
      if (ctx.state === "suspended") ctx.resume();
    }

    function play(int16Samples, sampleRate, channels) {
      if (!enabled || !ctx || ctx.state !== "running") return;
      var ch = Math.max(1, channels || 2);
      var frames = (int16Samples.length / ch) | 0;
      if (frames <= 0) return;
      var buf = ctx.createBuffer(ch, frames, sampleRate || 48000);
      for (var c = 0; c < ch; c++) {
        var chan = buf.getChannelData(c);
        for (var i = 0; i < frames; i++) {
          chan[i] = int16Samples[i * ch + c] / 32768.0;
        }
      }
      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      var now = ctx.currentTime;
      if (nextTime < now) nextTime = now;
      src.start(nextTime);
      nextTime += buf.duration;
    }

    return {
      unlock: unlock,
      play: play,
      setEnabled: function (v) { enabled = !!v; if (enabled) unlock(); },
      isEnabled: function () { return enabled; }
    };
  }

  function mount(container, options) {
    var opts = options || {};
    container.innerHTML =
      '<div class="forthos-widget">' +
      '  <div class="forthos-bar">' +
      '    <strong class="forthos-title">ForthOS</strong>' +
      '    <span class="forthos-status" data-role="status">Booting…</span>' +
      '    <div class="forthos-actions">' +
      '      <button type="button" data-action="reset">Reset Apps</button>' +
      '      <button type="button" data-action="reboot">Reboot</button>' +
      '      <button type="button" data-action="sound">Sound: On</button>' +
      '      <button type="button" data-action="tone">Tone</button>' +
      '      <label class="forthos-upload">Upload File<input type="file" data-role="upload" hidden></label>' +
      '      <button type="button" data-action="reset-disk">Reset Disk</button>' +
      '    </div>' +
      '  </div>' +
      '  <div class="forthos-panes">' +
      '    <pre class="forthos-term" tabindex="0" data-role="term"></pre>' +
      '    <div class="forthos-gfx-wrap">' +
      '      <canvas class="forthos-canvas" width="256" height="128" data-role="canvas"></canvas>' +
      '    </div>' +
      '  </div>' +
      '</div>';

    var statusEl = container.querySelector('[data-role="status"]');
    var termEl = container.querySelector('[data-role="term"]');
    var canvas = container.querySelector('[data-role="canvas"]');
    var ctx2d = canvas.getContext("2d");
    var uploadEl = container.querySelector('[data-role="upload"]');
    var soundBtn = container.querySelector('[data-action="sound"]');

    var audio = createAudioService();
    var decoder = new global.TextDecoder("utf-8", { fatal: false });
    var termText = "";
    var byteBuf = [];
    var session = null;

    function appendOutput(b) {
      if (b === 13) return;
      if (b === 8) {
        if (termText.length > 0) termText = termText.slice(0, -1);
      } else {
        byteBuf.push(b);
        if (b < 0x80 || byteBuf.length >= 4) {
          termText += decoder.decode(new Uint8Array(byteBuf), { stream: true });
          byteBuf.length = 0;
        }
      }
      if (termText.length > 32000) termText = termText.slice(-24000);
      termEl.textContent = termText;
      termEl.scrollTop = termEl.scrollHeight;
    }

    function drawDisplay(rgba, w, h) {
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      var img = new global.ImageData(rgba, w, h);
      ctx2d.putImageData(img, 0, 0);
    }

    function start() {
      if (session) session.stop();
      termText = "";
      termEl.textContent = "";
      statusEl.textContent = "Booting…";
      return global.ForthOS.boot({
        bundleUrl: opts.bundleUrl,
        bundle: opts.bundle,
        storageKey: opts.storageKey,
        onOutput: appendOutput,
        onDisplay: drawDisplay,
        onAudio: function (samples, rate, ch) { audio.play(samples, rate, ch); },
        onPower: function (op) {
          if (op === 2) global.setTimeout(start, 20);
          else statusEl.textContent = "Halted";
        },
        onHalt: function () { statusEl.textContent = "Halted"; },
        onLog: function (msg) {
          termText += "\n" + msg + "\n";
          termEl.textContent = termText;
        }
      }).then(function (s) {
        session = s;
        statusEl.textContent = "Running (pure JS)";
        termEl.focus();
        return s;
      }).catch(function (err) {
        statusEl.textContent = "Error: " + err.message;
        throw err;
      });
    }

    termEl.addEventListener("keydown", function (ev) {
      audio.unlock();
      var bytes = encodeKeyEvent(ev);
      if (!bytes || !session) return;
      ev.preventDefault();
      for (var i = 0; i < bytes.length; i++) session.sendKey(bytes[i]);
    });

    termEl.addEventListener("paste", function (ev) {
      audio.unlock();
      var text = ev.clipboardData && ev.clipboardData.getData("text");
      if (text && session) {
        ev.preventDefault();
        session.sendText(text);
      }
    });

    container.querySelector('[data-action="reset"]').addEventListener("click", function () {
      audio.unlock();
      if (session) session.resetApps();
      termEl.focus();
    });

    container.querySelector('[data-action="reboot"]').addEventListener("click", function () {
      audio.unlock();
      start();
    });

    soundBtn.addEventListener("click", function () {
      audio.setEnabled(!audio.isEnabled());
      soundBtn.textContent = audio.isEnabled() ? "Sound: On" : "Sound: Off";
      termEl.focus();
    });

    container.querySelector('[data-action="tone"]').addEventListener("click", function () {
      audio.unlock();
      if (session) session.sendText("tone 440 200\r");
      termEl.focus();
    });

    container.querySelector('[data-action="reset-disk"]').addEventListener("click", function () {
      if (session) session.machine.clearSavedDisk();
      start();
    });

    uploadEl.addEventListener("change", function () {
      var file = uploadEl.files && uploadEl.files[0];
      if (!file || !session) return;
      var reader = new global.FileReader();
      reader.onload = function () {
        var safeName = file.name.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 32) || "upload.txt";
        var text = String(reader.result || "").replace(/\r\n/g, "\n").replace(/\n/g, " ");
        session.sendText("write /" + safeName + " " + text.slice(0, 200) + "\r");
      };
      reader.readAsText(file);
      uploadEl.value = "";
      termEl.focus();
    });

    return start();
  }

  global.ForthOS = global.ForthOS || {};
  global.ForthOS.mount = mount;
})(typeof window !== "undefined" ? window : globalThis);
