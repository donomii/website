/* forthos-core.js -- Pure JavaScript indirect-threaded ForthOS microkernel host.
 * Basic browser JavaScript only; zero Node, npm, or external dependencies. */
(function (global) {
  "use strict";

  function decodeBase64(b64) {
    var bin = global.atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i) & 0xff;
    }
    return out;
  }

  function encodeBase64(bytes) {
    var chunks = [];
    for (var i = 0; i < bytes.length; i += 0x8000) {
      var slice = bytes.subarray(i, Math.min(i + 0x8000, bytes.length));
      chunks.push(String.fromCharCode.apply(null, slice));
    }
    return global.btoa(chunks.join(""));
  }

  function ForthOSMachine(bundle, options) {
    this.bundle = bundle;
    this.options = options || {};
    this.imageBase = bundle.imageBase >>> 0;
    this.codeBase = bundle.codeBase >>> 0;
    this.primitiveBase = bundle.primitiveBase >>> 0;
    this.stackCells = bundle.stackCells || 64;
    this.abi = bundle.abi;
    this.symbols = bundle.symbols;

    var rawImage = decodeBase64(bundle.imageB64);
    this.mem = new Uint8Array(rawImage.length);
    this.mem.set(rawImage);
    this.view = new DataView(this.mem.buffer);
    this.roEnd = (this.symbols.KERNEL_RO_END || this.imageBase) >>> 0;

    this.disk = decodeBase64(bundle.diskB64);
    this.diskSectors = (this.disk.length / 512) | 0;
    this.storageKey = this.options.storageKey || "forthos-js-disk-v1";
    this._loadDiskOverlay();

    this.keyQueue = [];
    this.ticks = 0;
    this.halted = false;
    this.faulted = null;
    this.steps = 0;

    this.codeNames = bundle.codeNames || {};
    this.xtNames = bundle.xtNames || {};
    this.moduleBases = bundle.moduleBases || [];

    this.kernelDsp = new Uint32Array(this.stackCells);
    this.kernelRsp = new Uint32Array(this.stackCells);
    this.kernelDtop = 0;
    this.kernelRtop = 0;

    this.taskStacks = [];
    for (var t = 0; t < bundle.maxTasks; t++) {
      this.taskStacks.push({
        dsp: new Uint32Array(this.stackCells),
        rsp: new Uint32Array(this.stackCells)
      });
    }

    this.currentTask = -1; // -1 = kernel boot/schedule context
    this.ip = 0;
    this.dsp = this.kernelDsp;
    this.rsp = this.kernelRsp;
    this.dtop = 0;
    this.rtop = 0;
    this.arenaBase = 0;
    this.arenaLen = 0;
    this.moduleBasesPtr = 0;
    this.grantBase = 0;
    this.grantLen = 0;
    this.scheduleCursor = 0;
    this.criticalDepth = 0;

    this.handlers = this._buildHandlers();
    this._bootKernel();
  }

  ForthOSMachine.prototype._loadDiskOverlay = function () {
    if (!this.storageKey || !global.localStorage) return;
    try {
      var saved = global.localStorage.getItem(this.storageKey);
      if (!saved) return;
      var overlay = JSON.parse(saved);
      var keys = Object.keys(overlay);
      for (var i = 0; i < keys.length; i++) {
        var lba = parseInt(keys[i], 10);
        if (lba >= 0 && lba < this.diskSectors) {
          var bytes = decodeBase64(overlay[keys[i]]);
          if (bytes.length === 512) {
            this.disk.set(bytes, lba * 512);
          }
        }
      }
    } catch (_e) {
      /* Ignore corrupt localStorage overlay. */
    }
  };

  ForthOSMachine.prototype._saveDiskSector = function (lba, sectorBytes) {
    if (!this.storageKey || !global.localStorage) return;
    try {
      var raw = global.localStorage.getItem(this.storageKey);
      var overlay = raw ? JSON.parse(raw) : {};
      overlay[String(lba)] = encodeBase64(sectorBytes);
      global.localStorage.setItem(this.storageKey, JSON.stringify(overlay));
    } catch (_e) {
      /* Ignore storage quota errors. */
    }
  };

  ForthOSMachine.prototype.clearSavedDisk = function () {
    if (this.storageKey && global.localStorage) {
      try {
        global.localStorage.removeItem(this.storageKey);
      } catch (_e) {}
    }
    this.disk = decodeBase64(this.bundle.diskB64);
  };

  ForthOSMachine.prototype._fault = function (msg) {
    var err = new Error("ForthOS fault: " + msg);
    err.isForthFault = true;
    throw err;
  };

  ForthOSMachine.prototype._offset = function (addr) {
    var u = addr >>> 0;
    var off = u - this.imageBase;
    if (u < this.imageBase || off < 0 || off >= this.mem.length) {
      this._fault("address out of range 0x" + u.toString(16));
    }
    return off;
  };

  ForthOSMachine.prototype._checkUserRead = function (addr, width) {
    if (this.currentTask < 0) return;
    var u = addr >>> 0;
    if (u >= this.imageBase && (u + width) <= this.roEnd) return;
    if (this.arenaLen > 0 && u >= this.arenaBase && (u + width) <= (this.arenaBase + this.arenaLen)) return;
    if (this.grantLen > 0 && u >= this.grantBase && (u + width) <= (this.grantBase + this.grantLen)) return;
    this._fault("read violation at 0x" + u.toString(16));
  };

  ForthOSMachine.prototype._checkUserWrite = function (addr, width) {
    var u = addr >>> 0;
    if (u < this.roEnd) {
      this._fault("write to read-only memory at 0x" + u.toString(16));
    }
    if (this.currentTask < 0) return;
    if (this.arenaLen > 0 && u >= this.arenaBase && (u + width) <= (this.arenaBase + this.arenaLen)) return;
    if (this.grantLen > 0 && u >= this.grantBase && (u + width) <= (this.grantBase + this.grantLen)) return;
    this._fault("write violation at 0x" + u.toString(16));
  };

  ForthOSMachine.prototype.rawRead32 = function (addr) {
    var u = addr >>> 0;
    if ((u & 3) !== 0) this._fault("misaligned 32-bit read at 0x" + u.toString(16));
    var off = this._offset(u);
    if (off + 4 > this.mem.length) this._fault("read out of range");
    return this.view.getUint32(off, true);
  };

  ForthOSMachine.prototype.rawWrite32 = function (addr, val) {
    var u = addr >>> 0;
    if ((u & 3) !== 0) this._fault("misaligned 32-bit write at 0x" + u.toString(16));
    if (u < this.roEnd) this._fault("write to read-only memory at 0x" + u.toString(16));
    var off = this._offset(u);
    if (off + 4 > this.mem.length) this._fault("write out of range");
    this.view.setUint32(off, val >>> 0, true);
  };

  ForthOSMachine.prototype.rawRead16 = function (addr) {
    var u = addr >>> 0;
    if ((u & 1) !== 0) this._fault("misaligned 16-bit read at 0x" + u.toString(16));
    var off = this._offset(u);
    if (off + 2 > this.mem.length) this._fault("read out of range");
    return this.view.getUint16(off, true);
  };

  ForthOSMachine.prototype.rawWrite16 = function (addr, val) {
    var u = addr >>> 0;
    if ((u & 1) !== 0) this._fault("misaligned 16-bit write at 0x" + u.toString(16));
    if (u < this.roEnd) this._fault("write to read-only memory at 0x" + u.toString(16));
    var off = this._offset(u);
    if (off + 2 > this.mem.length) this._fault("write out of range");
    this.view.setUint16(off, val & 0xffff, true);
  };

  ForthOSMachine.prototype.rawRead8 = function (addr) {
    return this.mem[this._offset(addr)];
  };

  ForthOSMachine.prototype.rawWrite8 = function (addr, val) {
    var u = addr >>> 0;
    if (u < this.roEnd) this._fault("write to read-only memory at 0x" + u.toString(16));
    this.mem[this._offset(u)] = val & 0xff;
  };

  ForthOSMachine.prototype.dpush = function (val) {
    this.dtop = (this.dtop - 1) & (this.stackCells - 1);
    this.dsp[this.dtop] = val >>> 0;
  };

  ForthOSMachine.prototype.dpop = function () {
    var val = this.dsp[this.dtop];
    this.dtop = (this.dtop + 1) & (this.stackCells - 1);
    return val >>> 0;
  };

  ForthOSMachine.prototype.dpeek = function (idx) {
    return this.dsp[(this.dtop + idx) & (this.stackCells - 1)] >>> 0;
  };

  ForthOSMachine.prototype.rpush = function (val) {
    this.rtop = (this.rtop - 1) & (this.stackCells - 1);
    this.rsp[this.rtop] = val >>> 0;
  };

  ForthOSMachine.prototype.rpop = function () {
    var val = this.rsp[this.rtop];
    this.rtop = (this.rtop + 1) & (this.stackCells - 1);
    return val >>> 0;
  };

  ForthOSMachine.prototype._tcbAddr = function (taskId) {
    var tcbBytes = this.abi.TCB_SIZE || this.abi.TCB_BYTES || 96;
    return (this.symbols.KERNEL_TCBS + taskId * tcbBytes) >>> 0;
  };

  ForthOSMachine.prototype._portAddr = function (port) {
    return (this.symbols.KERNEL_PORTS + port * this.abi.PORT_SIZE) >>> 0;
  };

  ForthOSMachine.prototype._portSend = function (port, value) {
    if (port < 0 || port >= this.bundle.kernelPortCount) return false;
    var base = this._portAddr(port);
    var count = this.rawRead32(base + this.abi.PORT_COUNT);
    if (count >= this.bundle.portCells) return false;
    var tail = this.rawRead32(base + this.abi.PORT_TAIL);
    this.rawWrite32(base + this.abi.PORT_DATA + tail * 4, value >>> 0);
    this.rawWrite32(base + this.abi.PORT_TAIL, (tail + 1) & (this.bundle.portCells - 1));
    this.rawWrite32(base + this.abi.PORT_COUNT, count + 1);
    return true;
  };

  ForthOSMachine.prototype._portRecv = function (port) {
    if (port < 0 || port >= this.bundle.kernelPortCount) return [0, false];
    var base = this._portAddr(port);
    var count = this.rawRead32(base + this.abi.PORT_COUNT);
    if (count === 0) return [0, false];
    var head = this.rawRead32(base + this.abi.PORT_HEAD);
    var val = this.rawRead32(base + this.abi.PORT_DATA + head * 4);
    this.rawWrite32(base + this.abi.PORT_HEAD, (head + 1) & (this.bundle.portCells - 1));
    this.rawWrite32(base + this.abi.PORT_COUNT, count - 1);
    return [val, true];
  };

  ForthOSMachine.prototype._dmaResolve = function (token) {
    var slotBits = this.abi.DMA_SLOT_BITS || 7;
    var slotMask = (1 << slotBits) - 1;
    var slot = token & slotMask;
    var gen = token >>> slotBits;
    if (slot >= this.bundle.dmaBufferCount || gen === 0) return 0;
    var stateAddr = (this.symbols.dma_states + slot * 4) >>> 0;
    var genAddr = (this.symbols.dma_generations + slot * 4) >>> 0;
    if (this.rawRead32(stateAddr) === (this.abi.DMA_STATE_ACTIVE || 2) &&
        this.rawRead32(genAddr) === gen) {
      return (this.symbols.dma_buffers + slot * this.bundle.dmaBufferBytes) >>> 0;
    }
    return 0;
  };

  ForthOSMachine.prototype._setKernelContext = function () {
    this.currentTask = -1;
    this.dsp = this.kernelDsp;
    this.rsp = this.kernelRsp;
    this.dtop = 0;
    this.rtop = 0;
    this.arenaBase = (this.symbols.kernel_forth_variables || 0) >>> 0;
    this.arenaLen = (this.bundle.kernelVariableBytes || 0) >>> 0;
    this.moduleBasesPtr = (this.symbols.kernel_module_bases || 0) >>> 0;
    this.grantBase = 0;
    this.grantLen = 0;
    this.criticalDepth = 0;
  };

  ForthOSMachine.prototype._bootKernel = function () {
    this._setKernelContext();
    this.ip = this.bundle.kernelBootStart >>> 0;
    var guard = 0;
    while (!this.halted && guard < 2000000) {
      guard++;
      var xt = this.rawRead32(this.ip);
      this.ip = (this.ip + 4) >>> 0;
      if (xt === this.bundle.kernelBootReturn) {
        break;
      }
      this._executeXt(xt);
    }
  };

  ForthOSMachine.prototype._executeXt = function (xt) {
    var pname = this.xtNames[String(xt)];
    if (pname) {
      var fn = this.handlers[pname];
      if (!fn) {
        this._fault("unimplemented primitive 0x" + xt.toString(16) + " (" + pname + ")");
      }
      fn.call(this);
      return;
    }
    var code = this.rawRead32(xt);
    var kind = this.codeNames[String(code)];
    if (kind === "code_docol") {
      this.rpush(this.ip);
      this.ip = (xt + 4) >>> 0;
    } else if (kind === "code_docon") {
      this.dpush(this.rawRead32(xt + 4));
    } else if (kind === "code_dovar") {
      var packed = this.rawRead32(xt + 4);
      var modIdx = packed >>> 20;
      var modOff = packed & 0xfffff;
      var modBase = this.moduleBasesPtr ? this.rawRead32(this.moduleBasesPtr + modIdx * 4) : (this.moduleBases[modIdx] || 0);
      var base = (this.arenaBase + modBase + modOff) >>> 0;
      this.dpush(base);
    } else {
      this._fault("unknown xt 0x" + xt.toString(16) + " code 0x" + code.toString(16));
    }
  };

  ForthOSMachine.prototype._runTaskSlice = function (taskId, budget) {
    var tcb = this._tcbAddr(taskId);
    this.currentTask = taskId;
    this.ip = this.rawRead32(tcb + this.abi.TCB_IP);
    this.dsp = this.taskStacks[taskId].dsp;
    this.rsp = this.taskStacks[taskId].rsp;
    this.dtop = this.rawRead32(tcb + this.abi.TCB_DSP) & (this.stackCells - 1);
    this.rtop = this.rawRead32(tcb + this.abi.TCB_RSP) & (this.stackCells - 1);
    this.arenaBase = this.rawRead32(tcb + this.abi.TCB_ARENA);
    this.arenaLen = this.rawRead32(tcb + this.abi.TCB_ARENA_LEN);
    this.moduleBasesPtr = this.rawRead32(tcb + this.abi.TCB_MODULE_BASES);
    this.grantBase = this.rawRead32(tcb + this.abi.TCB_GRANT);
    this.grantLen = this.rawRead32(tcb + this.abi.TCB_GRANT_LEN);

    this.yielded = false;
    this.criticalDepth = 0;
    var count = 0;
    try {
      while ((count < budget || (this.criticalDepth > 0 && count < budget + 100000)) && !this.yielded && !this.halted) {
        var curState = this.rawRead32(tcb + this.abi.TCB_STATE);
        if (curState !== this.abi.STATE_RUNNABLE) break;
        var xt = this.rawRead32(this.ip);
        this.ip = (this.ip + 4) >>> 0;
        this._executeXt(xt);
        count++;
        this.steps++;
      }
    } catch (e) {
      if (e && e.isForthFault) {
        this.rawWrite32(tcb + this.abi.TCB_STATE, this.abi.STATE_DEAD);
        if (this.options.onLog) this.options.onLog("[fault] task " + taskId + ": " + e.message);
      } else {
        throw e;
      }
    }
    this.rawWrite32(tcb + this.abi.TCB_IP, this.ip);
    this.rawWrite32(tcb + this.abi.TCB_DSP, this.dtop);
    this.rawWrite32(tcb + this.abi.TCB_RSP, this.rtop);
    this._setKernelContext();
  };

  ForthOSMachine.prototype._scheduleNext = function () {
    this._setKernelContext();
    this.ip = this.bundle.kernelScheduleEntry >>> 0;
    this.dpush(this.scheduleCursor);
    this.dpush(0); // hart 0
    var guard = 0;
    while (!this.halted && guard < 200000) {
      guard++;
      var xt = this.rawRead32(this.ip);
      this.ip = (this.ip + 4) >>> 0;
      if (xt === this.bundle.kernelScheduleReturn) {
        var status = this.dpop();
        var handle = this.dpop();
        return { taskId: handle & 0xff, status: status | 0 };
      }
      this._executeXt(xt);
    }
    return { taskId: 0, status: this.abi.SCHEDULE_IDLE || 1 };
  };

  ForthOSMachine.prototype.step = function (nowTicks, budget) {
    if (this.halted) return 2;
    this.ticks = nowTicks >>> 0;
    var maxTurns = budget || 32;
    for (var turn = 0; turn < maxTurns; turn++) {
      var res = this._scheduleNext();
      if (res.status === (this.abi.SCHEDULE_SELECTED || 0)) {
        this.scheduleCursor = (res.taskId + 1) % this.bundle.maxTasks;
        this._runTaskSlice(res.taskId, 4096);
        if (this.halted) return 2;
      } else if (res.status === (this.abi.SCHEDULE_IDLE || 1)) {
        return 1;
      } else {
        this.halted = true;
        return 2;
      }
    }
    return 0;
  };

  ForthOSMachine.prototype.sendKey = function (byteVal) {
    this.keyQueue.push(byteVal & 0xff);
  };

  ForthOSMachine.prototype.sendText = function (text) {
    var enc = new global.TextEncoder();
    var bytes = enc.encode(text);
    for (var i = 0; i < bytes.length; i++) {
      this.keyQueue.push(bytes[i]);
    }
  };

  ForthOSMachine.prototype.resetApps = function () {
    /* Ctrl+\ (28) bypasses TERMINAL_BYTES directly into KERNEL_CONTROL_EVENTS. */
    this.keyQueue.unshift(28);
  };

  ForthOSMachine.prototype._buildHandlers = function () {
    var m = this;
    function s32(v) { return v | 0; }
    function u32(v) { return v >>> 0; }
    function flag(b) { return b ? 0xffffffff : 0; }

    return {
      "exit": function () { m.ip = m.rpop(); },
      "(literal)": function () { m.dpush(m.rawRead32(m.ip)); m.ip = u32(m.ip + 4); },
      "(string)": function () {
        var len = m.rawRead32(m.ip);
        var addr = u32(m.ip + 4);
        m.dpush(addr);
        m.dpush(len);
        m.ip = u32((addr + len + 3) & ~3);
      },
      "(branch)": function () {
        m.ip = m.rawRead32(m.ip);
      },
      "(zero-branch)": function () {
        var cond = m.dpop();
        m.ip = cond === 0 ? m.rawRead32(m.ip) : u32(m.ip + 4);
      },
      "execute": function () {
        var xt = m.dpop();
        m._executeXt(xt);
      },
      "dup": function () { m.dpush(m.dpeek(0)); },
      "drop": function () { m.dpop(); },
      "swap": function () { var b = m.dpop(), a = m.dpop(); m.dpush(b); m.dpush(a); },
      "over": function () { m.dpush(m.dpeek(1)); },
      "rot": function () { var c = m.dpop(), b = m.dpop(), a = m.dpop(); m.dpush(b); m.dpush(c); m.dpush(a); },
      "-rot": function () { var c = m.dpop(), b = m.dpop(), a = m.dpop(); m.dpush(c); m.dpush(a); m.dpush(b); },
      "nip": function () { var b = m.dpop(); m.dpop(); m.dpush(b); },
      "tuck": function () { var b = m.dpop(), a = m.dpop(); m.dpush(b); m.dpush(a); m.dpush(b); },
      "2dup": function () { var b = m.dpeek(0), a = m.dpeek(1); m.dpush(a); m.dpush(b); },
      "2drop": function () { m.dpop(); m.dpop(); },
      "+": function () { var b = m.dpop(), a = m.dpop(); m.dpush(u32(a + b)); },
      "-": function () { var b = m.dpop(), a = m.dpop(); m.dpush(u32(a - b)); },
      "*": function () { var b = s32(m.dpop()), a = s32(m.dpop()); m.dpush(u32(Math.imul(a, b))); },
      "/mod": function () {
        var b = m.dpop(), a = m.dpop();
        if (b === 0) m._fault("division by zero");
        m.dpush(u32(a % b));
        m.dpush(u32((a / b) | 0));
      },
      "1+": function () { m.dpush(u32(m.dpop() + 1)); },
      "1-": function () { m.dpush(u32(m.dpop() - 1)); },
      "and": function () { var b = m.dpop(), a = m.dpop(); m.dpush(u32(a & b)); },
      "or": function () { var b = m.dpop(), a = m.dpop(); m.dpush(u32(a | b)); },
      "xor": function () { var b = m.dpop(), a = m.dpop(); m.dpush(u32(a ^ b)); },
      "invert": function () { m.dpush(u32(~m.dpop())); },
      "=": function () { var b = m.dpop(), a = m.dpop(); m.dpush(flag(a === b)); },
      "<>": function () { var b = m.dpop(), a = m.dpop(); m.dpush(flag(a !== b)); },
      "<": function () { var b = s32(m.dpop()), a = s32(m.dpop()); m.dpush(flag(a < b)); },
      ">": function () { var b = s32(m.dpop()), a = s32(m.dpop()); m.dpush(flag(a > b)); },
      "u<": function () { var b = m.dpop(), a = m.dpop(); m.dpush(flag(a < b)); },
      "0=": function () { m.dpush(flag(m.dpop() === 0)); },
      "0<": function () { m.dpush(flag(s32(m.dpop()) < 0)); },
      "lshift": function () { var n = m.dpop(), a = m.dpop(); m.dpush(n >= 32 ? 0 : u32(a << n)); },
      "rshift": function () { var n = m.dpop(), a = m.dpop(); m.dpush(n >= 32 ? 0 : u32(a >>> n)); },
      "@": function () { var a = m.dpop(); m._checkUserRead(a, 4); m.dpush(m.rawRead32(a)); },
      "!": function () { var a = m.dpop(), v = m.dpop(); m._checkUserWrite(a, 4); m.rawWrite32(a, v); },
      "h@": function () { var a = m.dpop(); m._checkUserRead(a, 2); m.dpush(m.rawRead16(a)); },
      "h!": function () { var a = m.dpop(), v = m.dpop(); m._checkUserWrite(a, 2); m.rawWrite16(a, v); },
      "c@": function () { var a = m.dpop(); m._checkUserRead(a, 1); m.dpush(m.rawRead8(a)); },
      "c!": function () { var a = m.dpop(), v = m.dpop(); m._checkUserWrite(a, 1); m.rawWrite8(a, v); },
      "move": function () {
        var len = m.dpop(), dst = m.dpop(), src = m.dpop();
        if (len === 0) return;
        m._checkUserRead(src, len);
        m._checkUserWrite(dst, len);
        var so = m._offset(src), doff = m._offset(dst);
        m.mem.copyWithin(doff, so, so + len);
      },
      "yield": function () { m.yielded = true; },
      "me": function () { m.dpush(m.currentTask >= 0 ? m.currentTask : 0); },
      "hart": function () { m.dpush(0); },
      "hart-count": function () { m.dpush(1); },
      "ticks": function () { m.dpush(m.ticks); },
      "arena": function () { m.dpush(m.arenaBase); m.dpush(m.arenaLen); },
      "dma-addr": function () {
        var tok = m.dpop();
        var addr = m._dmaResolve(tok);
        if (!addr) m._fault("invalid dma token");
        m.dpush(addr);
      },
      "dma-valid?": function () { m.dpush(flag(m._dmaResolve(m.dpop()) !== 0)); },
      "dma@": function () {
        var off = m.dpop(), tok = m.dpop();
        var addr = m._dmaResolve(tok);
        if (!addr || (off & 3) !== 0 || off + 4 > m.bundle.dmaBufferBytes) m._fault("dma@");
        m.dpush(m.rawRead32(addr + off));
      },
      "dma!": function () {
        var off = m.dpop(), tok = m.dpop(), val = m.dpop();
        var addr = m._dmaResolve(tok);
        if (!addr || (off & 3) !== 0 || off + 4 > m.bundle.dmaBufferBytes) m._fault("dma!");
        m.rawWrite32(addr + off, val);
      },
      "dma-c@": function () {
        var off = m.dpop(), tok = m.dpop();
        var addr = m._dmaResolve(tok);
        if (!addr || off >= m.bundle.dmaBufferBytes) m._fault("dma-c@");
        m.dpush(m.rawRead8(addr + off));
      },
      "dma-c!": function () {
        var off = m.dpop(), tok = m.dpop(), val = m.dpop();
        var addr = m._dmaResolve(tok);
        if (!addr || off >= m.bundle.dmaBufferBytes) m._fault("dma-c!");
        m.rawWrite8(addr + off, val);
      },
      "dma-move": function () {
        var len = m.dpop(), doff = m.dpop(), dst = m.dpop(), soff = m.dpop(), src = m.dpop();
        var sa = m._dmaResolve(src), da = m._dmaResolve(dst);
        if (!sa || !da || soff + len > m.bundle.dmaBufferBytes || doff + len > m.bundle.dmaBufferBytes) m._fault("dma-move");
        var sb = m._offset(sa + soff), db = m._offset(da + doff);
        m.mem.copyWithin(db, sb, sb + len);
      },
      "irq-enable": function () { m.dpop(); },
      "irq-complete": function () { m.dpop(); },
      "irq-count": function () { m.dpop(); m.dpush(0); },
      "io-fence": function () {},
      "kernel-raw@": function () { m.dpush(m.rawRead32(m.dpop())); },
      "kernel-raw!": function () { var a = m.dpop(), v = m.dpop(); m.rawWrite32(a, v); },
      "kernel-raw-h@": function () { m.dpush(m.rawRead16(m.dpop())); },
      "kernel-raw-h!": function () { var a = m.dpop(), v = m.dpop(); m.rawWrite16(a, v); },
      "kernel-raw-c@": function () { m.dpush(m.rawRead8(m.dpop())); },
      "kernel-raw-c!": function () { var a = m.dpop(), v = m.dpop(); m.rawWrite8(a, v); },
      "kernel-atomic-swap": function () {
        var a = m.dpop(), v = m.dpop();
        var prev = m.rawRead32(a);
        m.rawWrite32(a, v);
        m.dpush(prev);
      },
      "kernel-critical-enter": function () { m.criticalDepth++; },
      "kernel-critical-exit": function () { if (m.criticalDepth > 0) m.criticalDepth--; },
      "kernel-fence": function () {},
      "kernel-grant": function () {
        m.dpush(m.grantBase >>> 0);
        m.dpush(m.grantLen >>> 0);
      },
      "kernel-grant-set": function () {
        var len = m.dpop();
        var base = m.dpop();
        m.grantBase = base >>> 0;
        m.grantLen = len >>> 0;
      },
      "kernel-stop": function () { m.halted = true; m.yielded = true; },
      "kernel-fault": function () {
        var kind = m.dpop();
        var detail = m.dpop();
        m._fault("kernel-fault kind=" + kind + " detail=" + detail);
      },
      "kernel-port-send?": function () {
        var port = m.dpop(), val = m.dpop();
        m.dpush(flag(m._portSend(port, val)));
      },
      "kernel-port-recv?": function () {
        var port = m.dpop();
        var res = m._portRecv(port);
        if (res[1]) {
          m.dpush(res[0]);
          m.dpush(0xffffffff);
        } else {
          m.dpush(0);
        }
      },
      "js-emit": function () {
        var b = m.dpop() & 0xff;
        if (m.options.onOutput) m.options.onOutput(b);
      },
      "js-key?": function () {
        if (m.keyQueue.length > 0) {
          m.dpush(m.keyQueue.shift());
          m.dpush(0xffffffff);
        } else {
          m.dpush(0);
        }
      },
      "js-display-present": function () {
        var h = m.dpop(), w = m.dpop(), addr = m.dpop();
        var bytes = w * h * 4;
        m._checkUserRead(addr, bytes);
        if (m.options.onDisplay) {
          var off = m._offset(addr);
          var rgba = new Uint8ClampedArray(bytes);
          for (var i = 0; i < bytes; i += 4) {
            rgba[i] = m.mem[off + i + 2];
            rgba[i + 1] = m.mem[off + i + 1];
            rgba[i + 2] = m.mem[off + i];
            rgba[i + 3] = 255;
          }
          m.options.onDisplay(rgba, w, h);
        }
        m.dpush(0xffffffff);
      },
      "js-audio-play": function () {
        var ch = m.dpop(), rate = m.dpop(), len = m.dpop(), addr = m.dpop();
        m._checkUserRead(addr, len);
        if (m.options.onAudio) {
          var off = m._offset(addr);
          var samples = new Int16Array(len >> 1);
          for (var i = 0; i < samples.length; i++) {
            samples[i] = m.view.getInt16(off + i * 2, true);
          }
          m.options.onAudio(samples, rate, ch);
        }
        m.dpush(0xffffffff);
      },
      "js-sector": function () {
        var writeFlag = m.dpop() !== 0;
        var lba = m.dpop();
        var token = m.dpop();
        var addr = m._dmaResolve(token);
        if (!addr || lba >= m.diskSectors) {
          m.dpush(0);
          return;
        }
        var dmaOff = m._offset(addr);
        var diskOff = lba * 512;
        if (writeFlag) {
          var sec = m.mem.subarray(dmaOff, dmaOff + 512);
          m.disk.set(sec, diskOff);
          m._saveDiskSector(lba, sec);
        } else {
          m.mem.set(m.disk.subarray(diskOff, diskOff + 512), dmaOff);
        }
        m.dpush(0xffffffff);
      },
      "js-disk-sectors": function () {
        m.dpush(m.diskSectors >>> 0);
      },
      "js-rng": function () {
        var buf = new Uint32Array(1);
        if (global.crypto && global.crypto.getRandomValues) {
          global.crypto.getRandomValues(buf);
        } else {
          buf[0] = (Math.random() * 0x100000000) >>> 0;
        }
        m.dpush(buf[0] >>> 0);
      },
      "js-rtc": function () {
        m.dpush(Math.floor(Date.now() / 1000) >>> 0);
      },
      "js-power": function () {
        var op = m.dpop();
        if (m.options.onPower) m.options.onPower(op);
        if (op === 1) m.halted = true;
      }
    };
  };

  function loadBundle(bundleUrl) {
    if (global.FORTHOS_BUNDLE) {
      return Promise.resolve(global.FORTHOS_BUNDLE);
    }
    return global.fetch(bundleUrl || "forthos-image.json").then(function (resp) {
      if (!resp.ok) throw new Error("Failed to load ForthOS bundle: " + resp.status);
      return resp.json();
    });
  }

  function boot(options) {
    var opts = options || {};
    var source = opts.bundle ? Promise.resolve(opts.bundle) : loadBundle(opts.bundleUrl);
    return source.then(function (bundle) {
      var machine = new ForthOSMachine(bundle, opts);
      var started = performance.now();
      var timer = null;
      var stopped = false;

      function tick() {
        if (stopped || machine.halted) return;
        var nowTicks = Math.floor((performance.now() - started) / 10);
        var status = machine.step(nowTicks, 64);
        if (status === 2) {
          if (opts.onHalt) opts.onHalt();
          return;
        }
        timer = global.setTimeout(tick, status === 1 ? 8 : 1);
      }

      timer = global.setTimeout(tick, 0);
      return {
        machine: machine,
        sendKey: function (b) { machine.sendKey(b); },
        sendText: function (t) { machine.sendText(t); },
        resetApps: function () { machine.resetApps(); },
        stop: function () { stopped = true; if (timer) global.clearTimeout(timer); }
      };
    });
  }

  global.ForthOS = {
    Machine: ForthOSMachine,
    loadBundle: loadBundle,
    boot: boot
  };
})(typeof window !== "undefined" ? window : globalThis);
