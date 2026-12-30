/**
 * Shared single-model, 4-seat Mikiri Web Worker for browser-side AI Mahjong.
 * Loads the 49.1 MB model package ONCE (OPFS cached) and maintains 4 lightweight
 * seat sessions + KV ring buffers (seat 0: human coach with topK=684 & outcome,
 * seats 1..3: AI opponents with topK=8).
 *
 * Compatible with GitHub Pages (single-threaded WASM SIMD128 + optional WebGPU,
 * no COOP/COEP or SharedArrayBuffer required).
 */

import { loadModelBytesWithCache } from "./opfs_cache.js";
import { parseMikiriPackage } from "./safetensors.js";
import { WebGpuMikiriBackend } from "./webgpu_backend.js";

const emptyStep = (frames = 0) => ({
  acted: false,
  frames_consumed: frames,
  chosen_action: -1,
  reply: null,
  top_k: [],
});

class TableWorkerController {
  constructor(post) {
    this.post = post;
    this.queue = Promise.resolve();
    this.wasm = null;
    this.wasmModelPtr = 0;
    this.compute = null;
    this.manifest = null;
    this.backendKind = null;
    this.seats = [null, null, null, null];
  }

  handle(req) {
    const next = this.queue.then(() => this.handleSerial(req));
    this.queue = next.catch(() => {});
    return next;
  }

  async handleSerial(req) {
    try {
      switch (req.kind) {
        case "init":
          await this.handleInit(req.id, req.options || {});
          return;
        case "configure_table": {
          const res = await this.handleConfigureTable(req);
          this.post({ id: req.id, ok: true, kind: "configure_table", ...res });
          return;
        }
        case "step_seat": {
          const result = await this.handleStepSeat(
            req.seat,
            req.events || [],
            Boolean(req.withOutcome),
            req.formatResult !== false
          );
          this.post({ id: req.id, ok: true, kind: "step_seat", result });
          return;
        }
        default:
          throw new Error(`mikiri-table: unknown request kind '${req.kind}'`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.post({ id: req.id, ok: false, error: message });
    }
  }

  wasmLastError() {
    if (!this.wasm) return "mikiri-table: WASM module not loaded";
    const ptr = this.wasm._mikiri_last_error();
    return ptr ? this.wasm.UTF8ToString(ptr) : "mikiri-table: native WASM call failed";
  }

  malloc(bytes) {
    const ptr = this.wasm._malloc(bytes);
    if (!ptr) throw new Error(`mikiri-table: WASM malloc(${bytes}) failed`);
    return ptr;
  }

  withCString(s, fn) {
    const wasm = this.wasm;
    const len = wasm.lengthBytesUTF8(s) + 1;
    const ptr = this.malloc(len);
    try {
      wasm.stringToUTF8(s, ptr, len);
      return fn(ptr);
    } finally {
      wasm._free(ptr);
    }
  }

  async loadPtPerUnitMap() {
    const fallback = { A: 40 / 3, B: 95 / 6, C: 40 / 3, H: 40 / 3 };
    try {
      const resp = await fetch(new URL("./mikiri.json", import.meta.url));
      if (!resp.ok) return fallback;
      const cfg = await resp.json();
      const map = {};
      for (const [id, w] of Object.entries(cfg["4"] || {})) {
        if (!Array.isArray(w) || w.length !== 4 || !w[3]) continue;
        map[id] = ((12500 / w[3]) * (w[0] + w[1] + w[2] + w[3])) / 15000;
      }
      return Object.keys(map).length ? map : fallback;
    } catch {
      return fallback;
    }
  }

  async handleInit(reqId, options) {
    this.dispose();
    try {
      const modelUrl = options.modelUrl || new URL("./riichi-4p-2613.safetensors", import.meta.url).href;
      const wasmUrl = options.wasmUrl || new URL("./mikiri.mjs", import.meta.url).href;
      const wgslUrl = options.wgslUrl || new URL("./mikiri_v1.wgsl", import.meta.url).href;
      const pref = options.backend || "auto";

      const rawBytes = options.modelBytes || (await loadModelBytesWithCache({
        url: modelUrl,
        cacheKey: options.cacheKey || "riichi-4p-2613.safetensors",
        expectedSha256: options.expectedSha256,
        onProgress: (loaded, total) => {
          this.post({ id: reqId, kind: "progress", loaded, total });
        },
      }));

      const pkg = parseMikiriPackage(rawBytes);
      if (pkg.manifest.game !== "riichi_4p") {
        throw new Error(`mikiri-table: expected riichi_4p package, got '${pkg.manifest.game}'`);
      }
      this.manifest = pkg.manifest;
      const valueSupport = pkg.manifest.outcome?.value_support || [-6.0, 9.0];
      const valueBins = pkg.manifest.outcome?.value_bins || 64;

      const modFactory = (await import(wasmUrl)).default;
      const wasm = await modFactory();
      this.wasm = wasm;
      const bufPtr = this.malloc(rawBytes.byteLength);
      try {
        wasm.HEAPU8.set(rawBytes, bufPtr);
        const modelPtr = wasm._mikiri_model_load_bytes(bufPtr, rawBytes.byteLength);
        if (!modelPtr) {
          throw new Error(this.wasmLastError());
        }
        this.wasmModelPtr = modelPtr;
      } finally {
        wasm._free(bufPtr);
      }

      let backendKind = "wasm";
      if (pref === "webgpu" || (pref === "auto" && (await WebGpuMikiriBackend.isSupported()))) {
        try {
          const wgslResp = await fetch(wgslUrl);
          if (!wgslResp.ok) throw new Error(`failed loading WGSL (${wgslResp.status})`);
          this.compute = await WebGpuMikiriBackend.create(pkg, await wgslResp.text());
          backendKind = "webgpu";
        } catch (err) {
          this.compute?.destroy();
          this.compute = null;
          if (pref === "webgpu") throw err;
        }
      }
      this.backendKind = backendKind;
      const ptPerUnitMap = await this.loadPtPerUnitMap();

      this.post({
        id: reqId,
        ok: true,
        kind: "init",
        backend: this.backendKind,
        ptPerUnitMap,
        valueSupport,
        valueBins,
        release: pkg.manifest.release,
      });
    } catch (err) {
      this.dispose();
      throw err;
    }
  }

  destroySeats() {
    for (let s = 0; s < 4; s++) {
      const ctx = this.seats[s];
      if (!ctx) continue;
      ctx.ring?.destroy();
      if (this.wasm && ctx.wasmSessionPtr) {
        this.wasm._mikiri_session_destroy(ctx.wasmSessionPtr);
      }
      this.seats[s] = null;
    }
  }

  async handleConfigureTable(req) {
    if (!this.wasm || !this.wasmModelPtr) {
      throw new Error("mikiri-table: worker not initialized");
    }
    const bot = req.bot || "B";
    const eastOnly = Boolean(req.eastOnly);
    const seatEvents = Array.isArray(req.seatEvents) ? req.seatEvents : [];
    this.destroySeats();

    for (let s = 0; s < 4; s++) {
      const topK = s === 0 ? 684 : 32;
      const sessionPtr = this.withCString(bot, (botPtr) =>
        this.wasm._mikiri_session_create_v2(this.wasmModelPtr, s, eastOnly ? 1 : 0, botPtr, topK)
      );
      if (!sessionPtr) throw new Error(this.wasmLastError());
      this.seats[s] = { seat: s, wasmSessionPtr: sessionPtr, ring: this.compute ? this.compute.createRing() : null };
    }

    for (let s = 0; s < 4; s++) {
      const evs = seatEvents[s];
      if (Array.isArray(evs) && evs.length > 0) {
        await this.handleStepSeat(s, evs, false, false);
      }
    }
    return { bot, eastOnly };
  }

  formatExternalResult(seatCtx, logits, probabilities, legalMask, framesConsumed, isLiveWrite, outcomeAct, outcomeTile, valueProbs, temperature) {
    const wasm = this.wasm;
    const ptrs = [];
    const copyBuf = (arr) => {
      if (!arr) return 0;
      const ptr = this.malloc(arr.byteLength);
      ptrs.push(ptr);
      if (arr instanceof Uint8Array) wasm.HEAPU8.set(arr, ptr);
      else wasm.HEAPF32.set(arr, ptr >> 2);
      return ptr;
    };
    try {
      const outPtr = wasm._mikiri_session_format_external_result_json(
        seatCtx.wasmSessionPtr,
        copyBuf(logits),
        copyBuf(probabilities),
        copyBuf(legalMask),
        framesConsumed,
        isLiveWrite ? 1 : 0,
        0,
        copyBuf(outcomeAct),
        copyBuf(outcomeTile),
        copyBuf(valueProbs),
        copyBuf(temperature)
      );
      if (!outPtr) throw new Error(this.wasmLastError());
      return JSON.parse(wasm.UTF8ToString(outPtr));
    } finally {
      for (const ptr of ptrs) wasm._free(ptr);
    }
  }

  async handleStepSeat(seat, events, withOutcome, formatResult = true) {
    if (!this.manifest || !this.wasm) {
      throw new Error("mikiri-table: worker not initialized");
    }
    const seatCtx = this.seats[seat];
    if (!seatCtx) {
      throw new Error(`mikiri-table: seat ${seat} not configured`);
    }
    const evList = Array.isArray(events) ? events : (events ? [events] : []);
    if (!evList.length) return emptyStep();

    if (this.backendKind === "wasm") {
      return this.withCString(JSON.stringify(evList), (ptr) => {
        const outPtr = this.wasm._mikiri_session_feed_json(seatCtx.wasmSessionPtr, ptr, withOutcome ? 1 : 0);
        if (!outPtr) throw new Error(this.wasmLastError());
        return formatResult ? JSON.parse(this.wasm.UTF8ToString(outPtr)) : emptyStep();
      });
    }

    // Hybrid WebGPU + WASM encoder with batched frame dispatch
    const a = this.manifest.actor;
    const cellElems = a.keys * a.slots;
    const ptrs = [];
    const alloc = (bytes) => {
      const p = this.malloc(bytes);
      ptrs.push(p);
      return p;
    };

    const pendingCells = [];
    const pendingMasks = [];
    let lastOut = null;
    let lastMask = null;
    let lastFrames = 0;
    let totalConsumed = 0;

    const resetBatch = () => {
      pendingCells.length = 0;
      pendingMasks.length = 0;
      lastOut = null;
      lastMask = null;
      lastFrames = 0;
      seatCtx.ring.reset();
    };

    const flushBatch = async (wantOutcome) => {
      const n = pendingCells.length;
      if (n === 0) return;
      const batchCells = new Int16Array(n * cellElems);
      const batchMasks = new Uint8Array(n * a.actions);
      for (let i = 0; i < n; i++) {
        batchCells.set(pendingCells[i], i * cellElems);
        batchMasks.set(pendingMasks[i], i * a.actions);
      }
      pendingCells.length = 0;
      pendingMasks.length = 0;
      lastOut = await this.compute.advance(seatCtx.ring, batchCells, batchMasks, n, wantOutcome);
      lastMask = batchMasks.subarray((n - 1) * a.actions, n * a.actions);
      lastFrames = n;
      totalConsumed += n;
    };

    try {
      const cellsPtr = alloc(cellElems * 2);
      const maskPtr = alloc(a.actions);
      const emitPtr = alloc(4);
      const resetPtr = alloc(4);

      for (let ei = 0; ei < evList.length; ei++) {
        const ev = evList[ei];
        const isLastEv = ei + 1 === evList.length;
        const evStr = JSON.stringify(ev);

        if (ev.type === "start_game" || ev.type === "start_kyoku") {
          resetBatch();
        }

        if (ev.type === "reach") {
          if (pendingCells.length > 0) await flushBatch(false);
          const pendingReply = this.withCString(evStr, (evPtr) => {
            const outPtr = this.wasm._mikiri_session_consume_pending_riichi_json(
              seatCtx.wasmSessionPtr, evPtr, totalConsumed
            );
            if (!outPtr) throw new Error(this.wasmLastError());
            return this.wasm.UTF8ToString(outPtr);
          });
          if (pendingReply.length > 0) {
            if (isLastEv) return formatResult ? JSON.parse(pendingReply) : emptyStep(totalConsumed);
            continue;
          }
        }

        const rc = this.withCString(evStr, (evPtr) =>
          this.wasm._mikiri_session_apply_and_project(
            seatCtx.wasmSessionPtr, evPtr, cellsPtr, maskPtr, emitPtr, resetPtr
          )
        );
        if (rc !== 0) throw new Error(this.wasmLastError());
        if (this.wasm.HEAP32[resetPtr >> 2] !== 0) {
          resetBatch();
        }
        if (this.wasm.HEAP32[emitPtr >> 2] !== 0) {
          pendingCells.push(this.wasm.HEAP16.slice(cellsPtr >> 1, (cellsPtr >> 1) + cellElems));
          pendingMasks.push(this.wasm.HEAPU8.slice(maskPtr, maskPtr + a.actions));
        }
      }

      if (pendingCells.length > 0) {
        await flushBatch(withOutcome && formatResult);
      }
    } finally {
      for (const p of ptrs) this.wasm._free(p);
    }

    if (!formatResult || !lastOut || !lastMask) return emptyStep(totalConsumed);

    const lastIdx = lastFrames - 1;
    const lastLogits = lastOut.logits.subarray(lastIdx * a.actions, (lastIdx + 1) * a.actions);
    const lastProbs = lastOut.probabilities.subarray(lastIdx * a.actions, (lastIdx + 1) * a.actions);

    let lastOutcomeAct, lastOutcomeTile, lastValue, lastTemp;
    if (withOutcome && this.manifest.outcome && lastOut.outcomeActionProbs && lastOut.outcomeTileDanger) {
      const o = this.manifest.outcome;
      const oaStride = a.actions * o.ending_classes;
      const tdStride = this.manifest.riichi.physical_tiles * o.opponents * o.tile_danger_classes;
      lastOutcomeAct = lastOut.outcomeActionProbs.subarray(lastIdx * oaStride, (lastIdx + 1) * oaStride);
      lastOutcomeTile = lastOut.outcomeTileDanger.subarray(lastIdx * tdStride, (lastIdx + 1) * tdStride);
      lastValue = lastOut.outcomeValueProbs?.subarray(lastIdx * o.value_bins, (lastIdx + 1) * o.value_bins);
      lastTemp = lastOut.outcomeTemperature?.subarray(lastIdx, lastIdx + 1);
    }

    return this.formatExternalResult(
      seatCtx, lastLogits, lastProbs, lastMask, totalConsumed, formatResult,
      lastOutcomeAct, lastOutcomeTile, lastValue, lastTemp
    );
  }

  dispose() {
    this.destroySeats();
    this.compute?.destroy();
    this.compute = null;
    if (this.wasm && this.wasmModelPtr) {
      this.wasm._mikiri_model_destroy(this.wasmModelPtr);
    }
    this.wasmModelPtr = 0;
    this.wasm = null;
    this.backendKind = null;
    this.manifest = null;
  }
}

const workerScope = globalThis;
if (typeof workerScope.postMessage === "function" && typeof workerScope.addEventListener === "function" && !workerScope.document) {
  const controller = new TableWorkerController((msg) => workerScope.postMessage(msg));
  workerScope.addEventListener("message", (ev) => {
    void controller.handle(ev.data);
  });
}

export { TableWorkerController };
