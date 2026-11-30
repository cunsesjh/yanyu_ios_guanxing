"use strict";
(() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });
  var __commonJS = (cb, mod) => function __require2() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };

  // awash/browser/context.js
  var require_context = __commonJS({
    "awash/browser/context.js"(exports, module) {
      "use strict";
      function loadAWash() {
        const context = globalThis;
        if (!context.WashSourceEngine || !context.WashSearchV2 || !context.WashFixedChain || !context.InfiniteSeedFrontier || !context.AWashSequence) {
          throw new Error("\u6D4F\u89C8\u5668 AWASH \u4E0A\u4E0B\u6587\u52A0\u8F7D\u5931\u8D25");
        }
        return context;
      }
      module.exports = { ROOT: "", loadAWash };
    }
  });

  // awash/role_stats.js
  var require_role_stats = __commonJS({
    "awash/role_stats.js"(exports, module) {
      "use strict";
      var sharedContext = null;
      function normalizeRoleStats(raw, context) {
        if (Number(raw.role_id) !== 1 || !raw.role_raw) return raw;
        const runtime = context || (sharedContext ||= require_context().loadAWash());
        const stats = runtime.WashRoleContext.roleStats(raw.role_raw, []);
        if (!stats) throw new Error("\u81EA\u52A8\u6D17\u8109\u65E0\u6CD5\u8BA1\u7B97\u4E3B\u89D2\u5C5E\u6027\uFF0C\u8BF7\u91CD\u65B0\u5BFC\u5165\u5B8C\u6574\u5B58\u6863\u3002");
        return Object.assign({}, raw, { role_stats: stats });
      }
      module.exports = { normalizeRoleStats };
    }
  });

  // awash/role_planner.js
  var require_role_planner = __commonJS({
    "awash/role_planner.js"(exports, module) {
      "use strict";
      function currentConflictPairs(raw, context) {
        const zi = Number(raw && raw.zizhi) || 153;
        const zz = context.ZZ_DATA[String(zi)];
        if (!zz) return [];
        const engine = new context.WashSourceEngine.Engine(
          context.TALENT_DATA,
          raw,
          {
            slotCount: Number(zz.num_talent) || 0,
            pity: Number(zz.bd_zz) || 0,
            eat: Number(zz.eat_xisui) || 0,
            eligibleZi: zi,
            advancePerDraw: true,
            dlcMode: !!raw.dlc_mode
          }
        );
        const state = engine.initialState(
          Object.assign({}, raw, { zizhi: zi })
        );
        const pairs = [];
        state.talents.forEach((carrierId, index) => {
          const id = Number(carrierId);
          if (!(id > 0) || id === 251 || engine.quality(id) !== 4 || engine.isShenmai(id)) return;
          const type = engine.talentType(id);
          for (let left = index - 1; left >= 0; left--) {
            const conflictId = Number(state.talents[left]);
            if (conflictId === 251 || engine.quality(conflictId) >= 4 || engine.talentType(conflictId) !== type) continue;
            if (engine.replaceablePositions(state, [conflictId]).includes(index)) {
              pairs.push({ conflictId, carrierId: id });
            }
            break;
          }
        });
        const shenmai = state.talents.map((id, index) => ({ id: Number(id), index })).filter((item) => item.id > 0 && engine.isShenmai(item.id));
        if (shenmai.length >= 2) {
          for (const carrier of shenmai) {
            const partner = shenmai.find((item) => item.id !== carrier.id);
            if (!partner || !engine.replaceablePositions(
              state,
              [partner.id]
            ).includes(carrier.index)) continue;
            pairs.push({
              conflictId: partner.id,
              carrierId: carrier.id,
              shenmaiPair: true
            });
          }
        }
        return pairs;
      }
      function beforeFirstPity(seq) {
        const firstPityIndex = seq.findIndex((item) => item && item.fromPity);
        return firstPityIndex >= 0 ? seq.slice(0, firstPityIndex) : seq;
      }
      function hasOrdinaryAnchorBeforeFirstPity(seq) {
        return beforeFirstPity(seq).some((item) => {
          if (!item || item.field || item.fromPity || item.shenmai || Number(item.id) === 251) return false;
          if (item.isAnchor === false || item.anchorEligible === false) {
            return false;
          }
          if (item.isAnchor === true || item.anchorEligible === true) {
            return true;
          }
          return Number(item.conflictId) > 0;
        });
      }
      function isShenmaiEvent(item) {
        if (!item) return false;
        const id = Number(item.id);
        return item.shenmai === true || item.isShenmai === true || id === 248 || id === 249 || id === 250;
      }
      function hasShenmaiMutualAnchorBeforeFirstPity(seq) {
        return beforeFirstPity(seq).filter(isShenmaiEvent).length >= 2;
      }
      function hasExchangeAnchorBeforeFirstPity(seq) {
        return hasOrdinaryAnchorBeforeFirstPity(seq) || hasShenmaiMutualAnchorBeforeFirstPity(seq);
      }
      function selectPlan(raw, sequenceInfo, options) {
        const o = options || {};
        const context = o.context || sequenceInfo.context;
        const pairs = currentConflictPairs(raw, context);
        const canDirectInfiniteExchange = pairs.length > 0;
        if (raw.luck_seed_inited) {
          return {
            methodOrder: ["fixed-current-chain"],
            preferredMethod: "fixed-current-chain",
            allowsInfiniteExchange: false,
            allowsPity: false,
            canDirectInfiniteExchange,
            directConflictPairs: pairs
          };
        }
        const seq = sequenceInfo && sequenceInfo.seq || [];
        const first = seq[0] || null;
        const firstSupportsInfinite = !!first && !first.fromPity && Number(first.conflictId) > 0;
        const hasLaterPity = seq.some((item) => item.fromPity);
        const hasOrdinaryPrePityAnchor = hasOrdinaryAnchorBeforeFirstPity(seq);
        const hasShenmaiPrePityAnchor = hasShenmaiMutualAnchorBeforeFirstPity(seq);
        const hasPrePityAnchor = hasOrdinaryPrePityAnchor || hasShenmaiPrePityAnchor;
        const allowsInfiniteExchange = firstSupportsInfinite || hasPrePityAnchor || canDirectInfiniteExchange;
        const allowsPity = !firstSupportsInfinite || hasLaterPity;
        const methodOrder = [];
        if (allowsInfiniteExchange) methodOrder.push("infinite-exchange");
        if (allowsPity) methodOrder.push("pity");
        return {
          methodOrder,
          preferredMethod: methodOrder[0] || null,
          allowsInfiniteExchange,
          allowsPity,
          hasOrdinaryAnchorBeforeFirstPity: hasOrdinaryPrePityAnchor,
          hasShenmaiMutualAnchorBeforeFirstPity: hasShenmaiPrePityAnchor,
          hasExchangeAnchorBeforeFirstPity: hasPrePityAnchor,
          canDirectInfiniteExchange,
          directConflictPairs: pairs
        };
      }
      module.exports = {
        currentConflictPairs,
        hasOrdinaryAnchorBeforeFirstPity,
        hasShenmaiMutualAnchorBeforeFirstPity,
        hasExchangeAnchorBeforeFirstPity,
        selectPlan
      };
    }
  });

  // awash/sequence.js
  var require_sequence = __commonJS({
    "awash/sequence.js"(exports, module) {
      (function(root) {
        "use strict";
        function engineFor(context, raw, zi) {
          const zz = context.ZZ_DATA[String(zi)];
          if (!zz) throw new Error(`\u8D44\u8D28\u8868\u7F3A\u5931: ${zi}`);
          return new context.WashSourceEngine.Engine(
            context.TALENT_DATA,
            raw,
            {
              slotCount: Number(zz.num_talent) || 0,
              pity: Number(zz.bd_zz) || 0,
              eat: Number(zz.eat_xisui) || 0,
              eligibleZi: zi,
              advancePerDraw: true,
              dlcMode: !!raw.dlc_mode
            }
          );
        }
        function readSequence(raw, options) {
          const o = options || {};
          const context = o.context || root;
          const zi = Number(o.zi) >= 150 ? Number(o.zi) : 153;
          const count = Math.max(12, Number(o.count) || 40);
          const cache = o.cache && typeof o.cache.get === "function" && typeof o.cache.set === "function" ? o.cache : null;
          const cacheKey = cache ? `awash:sequence:${JSON.stringify({
            zi,
            count,
            seed: raw && raw.seed,
            luck_seed: raw && raw.luck_seed,
            luck_seed_inited: !!(raw && raw.luck_seed_inited),
            born_talent_rc: raw && raw.born_talent_rc,
            tal_lucky: raw && raw.tal_lucky,
            zizhi: raw && raw.zizhi,
            dlc_mode: !!(raw && raw.dlc_mode),
            talents: (raw && raw.talents || []).map((item) => ({
              id: Number(item && item.id != null ? item.id : item),
              locked: !!(item && item.locked)
            }))
          })}` : "";
          if (cache && cache.has(cacheKey)) {
            return cache.get(cacheKey);
          }
          const engine = engineFor(context, raw, zi);
          const initial = engine.initialState(
            Object.assign({}, raw, { zizhi: zi })
          );
          const field = new Set(initial.talents.map(Number));
          let state = initial;
          const lastByType = /* @__PURE__ */ new Map();
          const seq = [];
          for (const id of state.talents.map(Number)) {
            if (engine.quality(id) === 4 || engine.isShenmai(id)) continue;
            lastByType.set(engine.talentType(id), { id, wash: 0 });
          }
          for (let wash = 1; wash <= 12e3 && seq.length < count; wash++) {
            const result = engine.wash(state, []);
            state = result.state;
            for (const event of result.generatedEvents || []) {
              const id = Number(event.id);
              const type = engine.talentType(id);
              if (engine.quality(id) === 4) {
                const conflict = lastByType.get(type);
                const conflictId = conflict ? Number(conflict.id) || 0 : 0;
                seq.push({
                  no: seq.length + 1,
                  wash,
                  id,
                  fromPity: !!event.fromPity,
                  shenmai: engine.isShenmai(id),
                  field: field.has(id),
                  conflictId,
                  conflictWash: conflict ? Number(conflict.wash) || 0 : 0,
                  isAnchor: conflictId > 0
                });
              }
              if (engine.quality(id) < 4 && id !== 251) {
                lastByType.set(type, { id, wash });
              }
            }
          }
          const output = {
            zizhi: zi,
            slots: engine.slotCount,
            seq,
            context,
            raw
          };
          if (cache) cache.set(cacheKey, output);
          return output;
        }
        const api = Object.freeze({ readSequence });
        root.AWashSequence = api;
        if (typeof module !== "undefined" && module.exports) {
          module.exports = api;
        }
      })(typeof globalThis !== "undefined" ? globalThis : exports);
    }
  });

  // awash/browser/node_shims.js
  var require_node_shims = __commonJS({
    "awash/browser/node_shims.js"(exports, module) {
      "use strict";
      function simpleHash(value) {
        const bytes = new TextEncoder().encode(String(value));
        return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
      }
      var BrowserWorkerAdapter = class {
        constructor() {
          this.handlers = { message: [], error: [] };
          this.cancelled = false;
          this.worker = new globalThis.Worker(new URL(
            "awash-browser-checkpoint-worker.js",
            globalThis.location.href
          ));
          this.worker.onmessage = (event) => {
            if (this.cancelled) return;
            const message = event.data || {};
            this.handlers.message.forEach((handler) => handler(message));
          };
          this.worker.onerror = (event) => {
            if (this.cancelled) return;
            const error = event.error || new Error(
              event.message || "\u6D4F\u89C8\u5668\u68C0\u67E5\u70B9 Worker \u8FD0\u884C\u5931\u8D25"
            );
            this.handlers.error.forEach((handler) => handler(error));
          };
        }
        on(type, callback) {
          if (this.handlers[type]) this.handlers[type].push(callback);
          return this;
        }
        once(type, callback) {
          const wrapper = (value) => {
            this.handlers[type] = this.handlers[type].filter((handler) => handler !== wrapper);
            callback(value);
          };
          return this.on(type, wrapper);
        }
        postMessage(message) {
          if (!this.cancelled) this.worker.postMessage(message);
        }
        terminate() {
          this.cancelled = true;
          this.worker.terminate();
          return Promise.resolve();
        }
      };
      module.exports = {
        fs: {},
        crypto: {
          createHash() {
            let value = "";
            return {
              update(input) {
                value += String(input);
                return this;
              },
              digest() {
                return simpleHash(value);
              }
            };
          }
        },
        os: {
          availableParallelism() {
            return Math.max(1, Number(
              globalThis.navigator && globalThis.navigator.hardwareConcurrency
            ) || 2) * 2;
          },
          cpus() {
            return Array.from({ length: this.availableParallelism() }, () => ({}));
          }
        },
        path: {
          join() {
            const parts = Array.from(arguments).map(String);
            const absolute = parts[0] && parts[0].startsWith("/");
            const normalized = [];
            for (const part of parts.join("/").split("/")) {
              if (!part || part === ".") continue;
              if (part === "..") normalized.pop();
              else normalized.push(part);
            }
            return `${absolute ? "/" : ""}${normalized.join("/")}` || ".";
          }
        },
        workerThreads: {
          Worker: BrowserWorkerAdapter,
          parentPort: null,
          workerData: null
        }
      };
    }
  });

  // awash-shim:/Users/cunses/Documents/ChatGPT/guanxing/awash/browser/node_shims.js?export=crypto
  var require_node_shims2 = __commonJS({
    "awash-shim:/Users/cunses/Documents/ChatGPT/guanxing/awash/browser/node_shims.js?export=crypto"(exports, module) {
      module.exports = require_node_shims().crypto;
    }
  });

  // awash-shim:/Users/cunses/Documents/ChatGPT/guanxing/awash/browser/node_shims.js?export=path
  var require_node_shims3 = __commonJS({
    "awash-shim:/Users/cunses/Documents/ChatGPT/guanxing/awash/browser/node_shims.js?export=path"(exports, module) {
      module.exports = require_node_shims().path;
    }
  });

  // awash-shim:/Users/cunses/Documents/ChatGPT/guanxing/awash/browser/node_shims.js?export=worker_threads
  var require_node_shims4 = __commonJS({
    "awash-shim:/Users/cunses/Documents/ChatGPT/guanxing/awash/browser/node_shims.js?export=worker_threads"(exports, module) {
      module.exports = require_node_shims().workerThreads;
    }
  });

  // awash/browser/initial_route_search.js
  var require_initial_route_search = __commonJS({
    "awash/browser/initial_route_search.js"(exports, module) {
      "use strict";
      var { normalizeRoleStats } = require_role_stats();
      var initialized = null;
      function toWasmState(raw) {
        raw = normalizeRoleStats(raw, globalThis);
        return {
          mode: "seed",
          zizhi: Number(raw.zizhi) || 153,
          sex: Number(raw.sex) || 1,
          vip: Number(raw.vip) || 1,
          seed: Number(raw.seed) || 0,
          luck_seed: raw.luck_seed_inited ? Number(raw.luck_seed) || 0 : 0,
          luck_seed_inited: !!raw.luck_seed_inited,
          role_id: Number(raw.role_id) || 0,
          salt: Number(raw.salt) || 0,
          born_rc: Number(raw.born_talent_rc) || 0,
          has_born_talent: true,
          rng_variant: "73324",
          talents: (raw.talents || []).map((item) => ({
            id: Number(item && item.id != null ? item.id : item),
            locked: !!(item && item.locked)
          })).filter((item) => item.id > 0),
          tal_lucky: Number(raw.tal_lucky) || 0,
          total_wash: Number(raw.total_wash) || 0,
          total_talent_bars: Number(raw.total_talent_bars) || 0,
          total_pills: Number(raw.total_pills) || 0,
          bag_pills: Number(raw.bag_pills) || 0,
          has_bag_pills: !!raw.has_bag_pills,
          gold_count: Number(raw.gold_count) || 0,
          pity_count: Number(raw.pity_count) || 0,
          quality_counts: raw.quality_counts || { 1: 0, 2: 0, 3: 0, 4: 0 },
          last_purple_total_pills: raw.last_purple_total_pills,
          exchange_count: Number(raw.exchange_count) || 0,
          str_gift: Number(raw.str_gift) || 0,
          con_gift: Number(raw.con_gift) || 0,
          dex_gift: Number(raw.dex_gift) || 0,
          int_gift: Number(raw.int_gift) || 0,
          role_level: Number(raw.role_level) || 90,
          role_stats: raw.role_stats || { str_val: 0, dex: 0, con: 0, int_val: 0 },
          global_vars: raw.global_vars || {}
        };
      }
      function resolveTargets(value) {
        const rows = Array.isArray(value) ? value : String(value || "").split(",").map((item) => item.trim()).filter(Boolean);
        return rows.map((item) => {
          const numeric = Number(item);
          if (Number.isInteger(numeric) && globalThis.TALENT_DATA[numeric]) {
            return numeric;
          }
          const found = Object.values(globalThis.TALENT_DATA).find((talent) => talent && talent.name === String(item));
          if (!found) throw new Error(`\u672A\u77E5\u76EE\u6807\u8109\uFF1A${item}`);
          return Number(found.id);
        });
      }
      async function getInitialRouteContext() {
        if (!initialized) {
          initialized = Promise.resolve(globalThis.initWasm()).then((ok) => {
            if (!ok || !globalThis.wasmInitEngine(
              globalThis.TALENT_DATA,
              globalThis.ZZ_DATA
            )) {
              throw new Error("AWASH \u6D4F\u89C8\u5668\u521D\u59CB\u8DEF\u7EBF\u5F15\u64CE\u521D\u59CB\u5316\u5931\u8D25");
            }
            return globalThis;
          }).catch((error) => {
            initialized = null;
            throw error;
          });
        }
        return initialized;
      }
      async function searchInitialRoute(raw, targetText, options) {
        const opts = options || {};
        const context = await getInitialRouteContext();
        if (!context.wasmSetState(toWasmState(raw))) {
          throw new Error("AWASH \u6D4F\u89C8\u5668\u521D\u59CB\u8DEF\u7EBF\u72B6\u6001\u5199\u5165\u5931\u8D25");
        }
        const targets = resolveTargets(targetText);
        const result = context.wasmSearchWashRoutes({
          desired_ids: targets,
          max_pad: Number(opts.maxPad) || 0,
          horizon: Number(opts.horizon) || 2e3,
          top_n: Number(opts.topN) || 6,
          allow_open_slot: true,
          allow_pity: true
        });
        return { context, result, targets };
      }
      module.exports = {
        getInitialRouteContext,
        toWasmState,
        searchInitialRoute
      };
    }
  });

  // awash/fixed_chain_initial_route.js
  var require_fixed_chain_initial_route = __commonJS({
    "awash/fixed_chain_initial_route.js"(exports, module) {
      "use strict";
      var { loadAWash } = require_context();
      var {
        searchInitialRoute
      } = require_initial_route_search();
      var sharedAWashContext = null;
      function getAWashContext() {
        if (!sharedAWashContext) {
          sharedAWashContext = loadAWash();
        }
        return sharedAWashContext;
      }
      function orderedState(state, keepIds) {
        const keep = keepIds.filter((id) => state.talents.includes(Number(id)));
        const keepSet = new Set(keep);
        return Object.assign({}, state, {
          talents: keep.concat(
            state.talents.filter((id) => !keepSet.has(Number(id)))
          )
        });
      }
      function idByName(context, name) {
        const item = Object.values(context.TALENT_DATA).find((value) => value && value.name === name);
        return item ? Number(item.id) : 0;
      }
      function validateHeldTargets(steps, heldIds) {
        const held = Array.from(new Set(
          (heldIds || []).map(Number)
        ));
        const failures = [];
        if (!held.length) return { ok: true, failures };
        for (const [index, step] of (steps || []).entries()) {
          if (!step || typeof step !== "object") continue;
          if (step.op === "exchange" && held.includes(Number(step.removedId))) {
            failures.push(
              `step ${index + 1}: removed held target ${Number(step.removedId)}`
            );
            continue;
          }
          const keepIds = step.op === "wash" ? (step.keepIds || []).map(Number) : step.op === "locks" ? (step.lockIds || []).map(Number) : null;
          if (!keepIds) continue;
          const missing = held.filter((id) => !keepIds.includes(id));
          if (missing.length) {
            failures.push(
              `step ${index + 1}: ${step.op} did not keep ` + missing.join(",")
            );
          }
        }
        return {
          ok: failures.length === 0,
          failures
        };
      }
      function materializeInitialRoute(context, raw, targets, route) {
        const engineFor = (zi) => {
          const normalized = Math.max(150, Math.min(154, Number(zi) || 153));
          const zz = context.ZZ_DATA[String(normalized)] || context.ZZ_DATA["153"];
          return new context.WashSourceEngine.Engine(
            context.TALENT_DATA,
            raw,
            {
              slotCount: Number(zz.num_talent),
              pity: Number(zz.bd_zz),
              eat: Number(zz.eat_xisui),
              eligibleZi: normalized,
              advancePerDraw: true,
              dlcMode: !!raw.dlc_mode
            }
          );
        };
        let zizhi = Math.max(150, Math.min(154, Number(raw.zizhi) || 153));
        let engine = engineFor(zizhi);
        let state = engine.initialState(
          Object.assign({}, raw, { zizhi })
        );
        let pills = 0;
        let washes = 0;
        let locks = (raw.talents || []).filter((item) => item && item.locked).map((item) => Number(item.id)).filter((id) => id > 0);
        let pendingRelayRestore = null;
        const steps = [];
        const pushLocks = () => {
          const lockIds = locks.filter((id) => state.talents.includes(id));
          const previous = steps.length ? steps[steps.length - 1] : null;
          if (previous && previous.op === "locks" && previous.lockIds.join(",") === lockIds.join(",")) {
            return;
          }
          steps.push({ op: "locks", lockIds });
        };
        const washTo = (targetWash) => {
          const delta = Math.max(0, Number(targetWash) - washes);
          if (!delta) return;
          pushLocks();
          let count = 0;
          let cost = 0;
          const generatedPurples = [];
          const pityPurples = [];
          while (count < delta) {
            state = orderedState(state, locks);
            const keepIds = locks.filter(
              (id) => state.talents.includes(Number(id))
            );
            const result = engine.wash(
              state,
              keepIds.map((_, index) => index)
            );
            state = result.state;
            count += 1;
            washes += 1;
            cost += Number(result.cost) || 0;
            (result.generatedEvents || []).filter((event) => engine.quality(Number(event.id)) === 4).forEach((event) => generatedPurples.push({
              at: count,
              id: Number(event.id),
              fromPity: !!event.fromPity
            }));
            if (result.pityPurpleId != null) {
              pityPurples.push({
                at: count,
                id: Number(result.pityPurpleId)
              });
            }
          }
          pills += cost;
          steps.push({
            op: "wash",
            keepIds: locks.slice(),
            count,
            cost,
            generatedPurples,
            pityPurples,
            stopReason: "decision"
          });
        };
        for (const [actionIndex, action] of (route.actions || []).entries()) {
          washTo(action.wash_no);
          if (action.kind === "open_slot") {
            const fromZizhi = zizhi;
            const note = String(action.note || "");
            const noted = /开槽至\s*(15[0-4])/.exec(note);
            zizhi = noted ? Number(noted[1]) : Math.min(154, zizhi + 1);
            engine = engineFor(zizhi);
            state = zizhi >= 154 ? engine.upgradeToFour(Object.assign({}, state, { zizhi })) : engine.upgradeToThree(Object.assign({}, state, { zizhi }));
            steps.push({
              op: "upgrade",
              fromZizhi,
              toZizhi: zizhi
            });
            continue;
          }
          if (action.kind === "skip") {
            continue;
          }
          if (action.kind === "pity") {
            continue;
          }
          if (action.kind === "lock" || action.kind === "keep") {
            const id = idByName(context, action.talent);
            if (!state.talents.includes(id)) {
              throw new Error(
                `\u52A8\u4F5C#${actionIndex + 1} ${action.kind} ${action.talent} \u4E0D\u5728\u573A @${action.wash_no}\u6D17`
              );
            }
            locks = locks.filter((value) => value !== id);
            locks.push(id);
            pushLocks();
            continue;
          }
          if (action.kind === "unlock") {
            const id = idByName(context, action.talent);
            locks = locks.filter((value) => value !== id);
            pushLocks();
            continue;
          }
          if (action.kind === "exchange") {
            const from = idByName(context, action.from);
            const to = idByName(context, action.to);
            state = orderedState(state, locks);
            let carrier = from;
            if (state.talents.indexOf(carrier) < 0) {
              throw new Error(`\u7F6E\u6362\u8F7D\u4F53 ${action.from} \u4E0D\u5728\u573A`);
            }
            const previousAction = route.actions[actionIndex - 1];
            const isRelayContinuation = previousAction && previousAction.kind === "exchange" && String(previousAction.to) === String(action.from);
            if (!isRelayContinuation) {
              pendingRelayRestore = locks.slice();
            }
            const relayCarriers = [];
            let relayFrom = action.to;
            for (let look = actionIndex + 1; look < (route.actions || []).length; look++) {
              const next = route.actions[look];
              if (!next || next.kind !== "exchange" || String(next.from) !== String(relayFrom)) break;
              relayCarriers.push(idByName(context, next.from));
              relayFrom = next.to;
            }
            for (const planned of relayCarriers) {
              const plannedType = engine.talentType(planned);
              const conflict = state.talents.find(
                (id) => id !== planned && id !== 251 && engine.quality(id) < 4 && engine.talentType(id) === plannedType
              );
              if (conflict && !locks.includes(conflict)) {
                locks.push(conflict);
              }
            }
            state = orderedState(state, locks);
            const chain = Array.isArray(action.chain) && action.chain.length ? action.chain.map((name) => idByName(context, name)) : [to];
            for (const expected of chain) {
              const position = state.talents.indexOf(carrier);
              if (position < 0) throw new Error(`\u7F6E\u6362\u94FE\u8F7D\u4F53\u4E0D\u5728\u573A: ${carrier}`);
              let exchangeLocks = locks.filter(
                (id) => state.talents.includes(id)
              );
              pushLocks();
              let replaced;
              try {
                replaced = engine.replace(state, position, exchangeLocks);
              } catch (error) {
                const type = engine.talentType(carrier);
                const conflict = state.talents.slice(0, position).reverse().find((id) => id !== 251 && engine.quality(id) < 4 && engine.talentType(id) === type) || state.talents.filter((id) => id !== carrier && id !== 251 && engine.quality(id) < 4 && engine.talentType(id) === type).pop();
                if (!conflict) {
                  throw new Error(
                    `${error.message} @\u52A8\u4F5C#${actionIndex + 1} ${action.from || ""}->${action.to || ""} \u6D17${washes}\uFF0C\u5F53\u524D\u8109=${state.talents.join(",")}\uFF0C\u9501=${exchangeLocks.join(",")}`
                  );
                }
                if (!exchangeLocks.includes(conflict)) {
                  exchangeLocks = exchangeLocks.concat([conflict]);
                }
                exchangeLocks = [conflict].concat(
                  exchangeLocks.filter((id) => id !== conflict)
                );
                state = orderedState(state, exchangeLocks);
                steps.push({ op: "locks", lockIds: exchangeLocks });
                const reorderedPosition = state.talents.indexOf(carrier);
                if (reorderedPosition < 0) {
                  throw error;
                }
                replaced = engine.replace(
                  state,
                  reorderedPosition,
                  exchangeLocks
                );
              }
              if (Number(replaced.addedId) !== expected) {
                throw new Error(
                  `\u7F6E\u6362\u7ED3\u679C\u4E0D\u4E00\u81F4: ${context.WashSearchV2.nameOf(carrier)} -> ${context.WashSearchV2.nameOf(replaced.addedId)}\uFF0C\u671F\u671B ${context.WashSearchV2.nameOf(expected)}`
                );
              }
              state = replaced.state;
              locks = locks.filter(
                (id) => id !== carrier && state.talents.includes(id)
              );
              steps.push({
                op: "exchange",
                carrierId: carrier,
                lockIds: exchangeLocks,
                removedId: carrier,
                addedId: expected
              });
              carrier = expected;
            }
            if (carrier !== to) throw new Error("\u7F6E\u6362\u94FE\u7EC8\u70B9\u4E0E\u76EE\u6807\u4E0D\u4E00\u81F4");
            const nextAction = route.actions[actionIndex + 1];
            const hasNextRelay = nextAction && nextAction.kind === "exchange" && String(nextAction.from) === String(action.to);
            if (!hasNextRelay && pendingRelayRestore) {
              locks = pendingRelayRestore.filter(
                (id) => state.talents.includes(id)
              );
              pendingRelayRestore = null;
              pushLocks();
            }
            continue;
          }
          if (action.kind !== "wash_to") {
            throw new Error(`\u672A\u77E5\u521D\u59CB\u8DEF\u7EBF\u52A8\u4F5C: ${action.kind}`);
          }
          if (action.pills_after != null && Number(action.pills_after) !== pills) {
            throw new Error(
              `${action.kind}@${action.wash_no} \u4E39\u8017\u4E0D\u4E00\u81F4`
            );
          }
        }
        pushLocks();
        if (washes !== Number(route.washes) || pills !== Number(route.pills)) {
          throw new Error(
            `\u521D\u59CB\u8DEF\u7EBF\u7EDF\u8BA1\u4E0D\u4E00\u81F4: ${pills}/${washes} != ${route.pills}/${route.washes}`
          );
        }
        let replayed;
        let replayMode = "v2";
        try {
          replayed = context.WashSearchV2.replay(raw, targets, steps);
          if (!replayed.ok || replayed.pills !== pills || replayed.washes !== washes || replayed.exchanges !== Number(route.exchanges)) {
            throw new Error("V2 replay statistics mismatch");
          }
        } catch (error) {
          const finalTalents = state.talents.slice();
          if (!targets.every((id) => finalTalents.includes(Number(id)))) {
            throw error;
          }
          replayMode = "source-engine";
          replayed = {
            ok: true,
            pills,
            washes,
            exchanges: Number(route.exchanges),
            finalTalents,
            finalStateKey: typeof engine.stateKey === "function" ? engine.stateKey(state) : void 0,
            compatibilityError: String(error && error.message || error)
          };
        }
        return {
          source: "awash-initial-route",
          actions: (route.actions || []).map(
            (item) => Object.assign({}, item)
          ),
          steps,
          replay: replayed,
          pills: replayed.pills,
          washes: replayed.washes,
          exchanges: replayed.exchanges,
          replayMode,
          compatibilityError: replayed.compatibilityError || ""
        };
      }
      async function findInitialRoutes(raw, targetIds, options) {
        const context = getAWashContext();
        const targets = Array.from(new Set(targetIds.map(Number)));
        const requiredHeldIds = Array.from(new Set(
          ((options || {}).requiredHeldIds || []).map(Number)
        ));
        const names = targets.map((id) => {
          const item = context.TALENT_DATA[String(id)];
          return item && item.name;
        });
        if (names.some((name) => !name)) {
          throw new Error("\u521D\u59CB\u641C\u7D22\u7F3A\u5C11\u5408\u6CD5\u76EE\u6807");
        }
        const requiredSet = new Set(requiredHeldIds);
        const fastRaw = requiredHeldIds.length ? Object.assign({}, raw, {
          talents: (raw.talents || []).map((item) => {
            const id = Number(item && item.id != null ? item.id : item);
            return Object.assign(
              {},
              typeof item === "object" ? item : { id },
              { locked: requiredSet.has(id) }
            );
          })
        }) : raw;
        const searched = await searchInitialRoute(
          fastRaw,
          names.join(","),
          Object.assign({
            // Keep a small candidate pool so callers can compare different
            // opening-slot timings and seed prefixes.  The native search
            // already ranks these; replay below remains the final verifier.
            topN: requiredHeldIds.length ? 8 : 6,
            horizon: 2e3
          }, options || {})
        );
        const routes = searched.result.routes || [];
        const verified = [];
        const verificationFailures = [];
        for (const route of routes) {
          try {
            const materialized = materializeInitialRoute(
              context,
              fastRaw,
              targets,
              route
            );
            const held = validateHeldTargets(
              materialized.steps,
              requiredHeldIds
            );
            if (!held.ok) continue;
            verified.push(Object.assign(materialized, {
              heldTargetsVerified: true
            }));
          } catch (error) {
            verificationFailures.push(String(
              error && error.message || error
            ));
          }
        }
        searched.result.verificationFailures = verificationFailures;
        verified.sort(
          (a, b) => a.replay.pills - b.replay.pills || a.replay.washes - b.replay.washes || a.replay.exchanges - b.replay.exchanges
        );
        if (verified.length || !requiredHeldIds.length) {
          return verified;
        }
        return [];
      }
      module.exports = {
        findInitialRoutes,
        materializeInitialRoute,
        validateHeldTargets
      };
    }
  });

  // awash/browser/fixed_chain_fixtures.js
  var require_fixed_chain_fixtures = __commonJS({
    "awash/browser/fixed_chain_fixtures.js"(exports, module) {
      "use strict";
      var { loadAWash } = require_context();
      function loadFixedChainContext() {
        return loadAWash();
      }
      module.exports = { loadFixedChainContext };
    }
  });

  // awash/jump_seed_search.js
  var require_jump_seed_search = __commonJS({
    "awash/jump_seed_search.js"(exports, module) {
      "use strict";
      var { loadAWash } = require_context();
      var { findInitialRoutes } = require_fixed_chain_initial_route();
      function engineFor(context, raw, zizhi) {
        const zz = context.ZZ_DATA[String(zizhi)];
        if (!zz || !zz.num_talent) {
          throw new Error(`\u8D44\u8D28 ${zizhi} \u6CA1\u6709\u53EF\u6D17\u69FD\u4F4D`);
        }
        return new context.WashSourceEngine.Engine(
          context.TALENT_DATA,
          raw,
          {
            slotCount: Number(zz.num_talent),
            pity: Number(zz.bd_zz),
            eat: Number(zz.eat_xisui),
            eligibleZi: zizhi,
            advancePerDraw: true,
            dlcMode: !!raw.dlc_mode
          }
        );
      }
      function checkpointRaw(baseRaw, state) {
        return Object.assign({}, baseRaw, {
          zizhi: Number(state.zizhi),
          seed: Number(state.bornSeed),
          luck_seed: Number(state.luckSeed),
          luck_seed_inited: state.luckSeed != null,
          born_talent_rc: Number(state.bornRC),
          tal_lucky: Number(state.talLucky),
          talents: (state.talents || []).map((id) => ({
            id: Number(id),
            locked: false
          }))
        });
      }
      function orderTargetBranches(candidates, targetOrder) {
        const order = Array.from(new Set(
          (targetOrder || []).map(Number)
        ));
        const orderIndex = (id) => {
          const index = order.indexOf(Number(id));
          return index < 0 ? order.length : index;
        };
        const firstWash = (candidate) => Math.min(
          Number.POSITIVE_INFINITY,
          ...(candidate.targetEvents || []).map(
            (event) => Number(event.wash)
          ).filter(Number.isFinite)
        );
        const vector = (candidate) => (candidate.keptTargetIds || []).slice().sort((a, b) => orderIndex(a) - orderIndex(b) || Number(a) - Number(b)).map(orderIndex);
        return (candidates || []).slice().sort((a, b) => {
          const ac = (a.keptTargetIds || []).length;
          const bc = (b.keptTargetIds || []).length;
          if (ac !== bc) return ac - bc;
          const av = vector(a);
          const bv = vector(b);
          for (let index = 0; index < Math.min(av.length, bv.length); index++) {
            if (av[index] !== bv[index]) return av[index] - bv[index];
          }
          return firstWash(a) - firstWash(b) || Number(a.preludePills) - Number(b.preludePills) || Number(a.preludeWashes) - Number(b.preludeWashes) || String(a.branchKey || "").localeCompare(
            String(b.branchKey || "")
          );
        }).map((candidate) => Object.assign({}, candidate, {
          keptTargetIds: (candidate.keptTargetIds || []).slice().sort((a, b) => orderIndex(a) - orderIndex(b) || Number(a) - Number(b))
        }));
      }
      function pickJumpPosition(engine, state, slots, onlyId) {
        const next = engine.wash(state, []).state.talents.slice(0, Math.max(0, slots - 1));
        for (let index = 0; index < state.talents.length; index++) {
          const id = Number(state.talents[index]);
          if (onlyId && id !== Number(onlyId)) continue;
          if (next.includes(id)) return index;
        }
        return -1;
      }
      function runJumpToFirstPity(context, raw, zizhi, jumps, options) {
        const o = options || {};
        const engine = engineFor(context, raw, zizhi);
        const slots = Number(
          context.ZZ_DATA[String(zizhi)].num_talent
        );
        const threshold = Number(engine.dlcMode ? 300 : engine.pity != null ? engine.pity : engine.ruleFor(zizhi).pity);
        const maxWashes = Math.max(
          1,
          Number(o.maxWashes) || 6e3
        );
        let state = engine.initialState(
          Object.assign({}, raw, { zizhi })
        );
        let washes = 0;
        let cost = 0;
        let done = 0;
        let since = 0;
        let pending = false;
        let activeJumpId = 0;
        const jumpsUsed = [];
        const naturalPurplesBeforePity = [];
        while (washes < maxWashes) {
          if (activeJumpId && o.allowRepeat !== false) {
            const position = state.talents.indexOf(activeJumpId);
            const repeat = pickJumpPosition(
              engine,
              state,
              slots,
              activeJumpId
            );
            if (position >= 0 && repeat >= 0) {
              const result2 = engine.wash(state, [position]);
              state = result2.state;
              washes += 1;
              cost += Number(result2.cost) || 0;
              done += 1;
              jumpsUsed.push({
                ordinal: done,
                wash: washes,
                id: activeJumpId,
                repeated: true
              });
              continue;
            }
            activeJumpId = 0;
          }
          if (done < jumps && (pending || since === (done === 0 ? 7 : slots))) {
            const position = pickJumpPosition(
              engine,
              state,
              slots
            );
            if (position >= 0) {
              const jumpedId = Number(state.talents[position]);
              const result2 = engine.wash(state, [position]);
              state = result2.state;
              washes += 1;
              cost += Number(result2.cost) || 0;
              done += 1;
              since = 0;
              pending = false;
              activeJumpId = jumpedId;
              jumpsUsed.push({
                ordinal: done,
                wash: washes,
                id: jumpedId
              });
              continue;
            }
            pending = true;
          }
          const result = engine.wash(state, []);
          state = result.state;
          washes += 1;
          cost += Number(result.cost) || 0;
          since += 1;
          for (const event of result.generatedEvents || []) {
            if (!event.fromPity && engine.quality(Number(event.id)) === 4) {
              naturalPurplesBeforePity.push({
                wash: washes,
                id: Number(event.id)
              });
            }
          }
          if (result.pityPurpleId != null) {
            return {
              zizhi,
              slots,
              requestedJumps: jumps,
              actualJumps: done,
              saturated: done < jumps,
              seed: Number(state.luckSeed),
              firstPityId: Number(result.pityPurpleId),
              preludeWashes: washes,
              preludePills: cost,
              state,
              jumpsUsed,
              naturalPurplesBeforePity
            };
          }
        }
        return null;
      }
      function cloneJumpState(state) {
        return Object.assign({}, state, {
          talents: (state.talents || []).slice()
        });
      }
      function createJumpLandingCursor(context, raw, zizhi, maxJump, options) {
        const o = options || {};
        const engine = engineFor(context, raw, zizhi);
        const slots = Number(
          context.ZZ_DATA[String(zizhi)].num_talent
        );
        const maxWashes = Math.max(
          1,
          Number(o.maxWashes) || 6e3
        );
        let state = engine.initialState(
          Object.assign({}, raw, { zizhi })
        );
        let washes = 0;
        let cost = 0;
        let done = 0;
        let since = 0;
        let pending = false;
        let activeJumpId = 0;
        const jumpsUsed = [];
        const naturalPurplesBeforePity = [];
        const snapshots = /* @__PURE__ */ new Map();
        const snapshot = () => ({
          jumps: done,
          state: cloneJumpState(state),
          washes,
          cost,
          jumpsUsed: jumpsUsed.map((item) => Object.assign({}, item)),
          naturalPurplesBeforePity: naturalPurplesBeforePity.map(
            (item) => Object.assign({}, item)
          )
        });
        snapshots.set(0, snapshot());
        function advanceTo(targetJump) {
          const wanted = Math.min(maxJump, Number(targetJump) || 0);
          if (snapshots.has(wanted)) return snapshots.get(wanted);
          while (washes < maxWashes && done < wanted) {
            if (activeJumpId && o.allowRepeat !== false) {
              const position = state.talents.indexOf(activeJumpId);
              const repeat = pickJumpPosition(
                engine,
                state,
                slots,
                activeJumpId
              );
              if (position >= 0 && repeat >= 0) {
                const result2 = engine.wash(state, [position]);
                state = result2.state;
                washes += 1;
                cost += Number(result2.cost) || 0;
                done += 1;
                jumpsUsed.push({
                  ordinal: done,
                  wash: washes,
                  id: activeJumpId,
                  repeated: true
                });
                snapshots.set(done, snapshot());
                continue;
              }
              activeJumpId = 0;
            }
            if (pending || since === (done === 0 ? 7 : slots)) {
              const position = pickJumpPosition(
                engine,
                state,
                slots
              );
              if (position >= 0) {
                const jumpedId = Number(state.talents[position]);
                const result2 = engine.wash(state, [position]);
                state = result2.state;
                washes += 1;
                cost += Number(result2.cost) || 0;
                done += 1;
                since = 0;
                pending = false;
                activeJumpId = jumpedId;
                jumpsUsed.push({
                  ordinal: done,
                  wash: washes,
                  id: jumpedId
                });
                snapshots.set(done, snapshot());
                continue;
              }
              pending = true;
            }
            const result = engine.wash(state, []);
            state = result.state;
            washes += 1;
            cost += Number(result.cost) || 0;
            since += 1;
            for (const event of result.generatedEvents || []) {
              if (!event.fromPity && engine.quality(Number(event.id)) === 4) {
                naturalPurplesBeforePity.push({
                  wash: washes,
                  id: Number(event.id)
                });
              }
            }
            if (result.pityPurpleId != null) return null;
          }
          return snapshots.get(wanted) || null;
        }
        return {
          engine,
          advanceTo,
          get builtJumps() {
            return done;
          },
          get prefixWashes() {
            return washes;
          }
        };
      }
      function finishJumpSnapshot(engine, zizhi, snapshot, options) {
        const o = options || {};
        const maxWashes = Math.max(
          1,
          Number(o.maxWashes) || 6e3
        );
        const boundarySpan = Math.max(
          1,
          Number(o.boundarySpan) || 16
        );
        const boundarySnapshots = [];
        let state = cloneJumpState(snapshot.state);
        let washes = Number(snapshot.washes) || 0;
        let cost = Number(snapshot.cost) || 0;
        const naturalPurplesBeforePity = (snapshot.naturalPurplesBeforePity || []).map(
          (item) => Object.assign({}, item)
        );
        const rememberBoundary = () => {
          boundarySnapshots.push({
            wash: washes,
            pills: cost,
            state: cloneJumpState(state)
          });
          while (boundarySnapshots.length > boundarySpan + 2) {
            boundarySnapshots.shift();
          }
        };
        rememberBoundary();
        while (washes < maxWashes) {
          const result = engine.wash(state, []);
          state = result.state;
          washes += 1;
          cost += Number(result.cost) || 0;
          rememberBoundary();
          for (const event of result.generatedEvents || []) {
            if (!event.fromPity && engine.quality(Number(event.id)) === 4) {
              naturalPurplesBeforePity.push({
                wash: washes,
                id: Number(event.id)
              });
            }
          }
          if (result.pityPurpleId != null) {
            return {
              zizhi,
              requestedJumps: Number(snapshot.jumps) || 0,
              actualJumps: (snapshot.jumpsUsed || []).length,
              saturated: false,
              seed: Number(state.luckSeed),
              firstPityId: Number(result.pityPurpleId),
              preludeWashes: washes,
              preludePills: cost,
              state,
              jumpsUsed: (snapshot.jumpsUsed || []).map(
                (item) => Object.assign({}, item)
              ),
              naturalPurplesBeforePity,
              boundarySnapshots,
              _probeWashes: washes
            };
          }
        }
        return null;
      }
      function enumerateLongLockSeeds(raw, options) {
        const o = options || {};
        if (raw && raw.luck_seed_inited) {
          throw new Error("\u8DF3\u8109\u679A\u4E3E\u8981\u6C42 luck_seed_inited=false");
        }
        const context = o.context || loadAWash();
        const zizhi = Number(o.zizhi) >= 150 ? Number(o.zizhi) : 153;
        const slots = Number(
          context.ZZ_DATA[String(zizhi)].num_talent
        );
        const engine = engineFor(context, raw, zizhi);
        const threshold = Number(engine.dlcMode ? 300 : engine.pity != null ? engine.pity : engine.ruleFor(zizhi).pity);
        const maxWashes = Math.max(
          1,
          Number(o.maxWashes) || 6e3
        );
        const maxStates = Math.max(
          1,
          Number(o.maxStates) || 5e5
        );
        const maxJump = Math.max(
          slots,
          Number(o.maxJump) || slots * 60
        );
        const maxPills = Number(o.maxPills) > 0 ? Number(o.maxPills) : Infinity;
        const useTape = o.useTape === true;
        const stopAtFirstNaturalPurple = o.stopAtFirstNaturalPurple === true;
        const allowAnyShortLock = o.allowAnyShortLock === true;
        const allowBoundaryShortLock = o.allowBoundaryShortLock === true;
        const boundaryLockWindow = Math.max(
          1,
          Number(o.boundaryLockWindow) || 6
        );
        const chainLimit = Math.max(
          1,
          Math.min(64, Math.trunc(Number(o.chainLimit) || 15))
        );
        const chainCache = o.chainCache instanceof Map ? o.chainCache : /* @__PURE__ */ new Map();
        const byLanding = /* @__PURE__ */ new Map();
        const bestByState = /* @__PURE__ */ new Map();
        const entries = [];
        const entryKeys = /* @__PURE__ */ new Set();
        const startedAt = Date.now();
        const metrics = {
          expanded: 0,
          generated: 0,
          truncated: false,
          longLockWashes: 0,
          repeatedJumps: 0,
          landingSeeds: 0,
          elapsedMs: 0,
          chainBuilds: 0,
          chainCacheHits: 0,
          entryStates: 0,
          anyShortLocks: 0,
          boundaryShortLocks: 0,
          pillPruned: 0
        };
        const stateKey = (state, activeId) => [
          state.zizhi,
          state.bornSeed,
          state.luckSeed == null ? "-" : state.luckSeed,
          state.bornRC,
          state.talLucky,
          state.talents.join(","),
          activeId || 0
        ].join("|");
        const remember = (node) => {
          const key = stateKey(node.state, node.activeId);
          const previous = bestByState.get(key);
          if (previous && previous.pills <= node.pills) return false;
          bestByState.set(key, node);
          return true;
        };
        const initialHeldIds = Array.from(new Set(
          (o.initialHeldIds || []).map(Number)
        )).filter((id) => id > 0);
        const initialHeldId = initialHeldIds[0] || 0;
        let initial = o.entryState ? Object.assign({}, o.entryState, {
          talents: (o.entryState.talents || []).slice()
        }) : engine.initialState(
          Object.assign({}, raw, { zizhi })
        );
        if (initialHeldId && initial.talents.includes(initialHeldId)) {
          initial = Object.assign({}, initial, {
            talents: [initialHeldId].concat(
              initial.talents.filter((id) => Number(id) !== initialHeldId)
            )
          });
        }
        const tape = [{
          bornSeed: Number(initial.bornSeed),
          bornRC: Number(initial.bornRC)
        }];
        const tapeRows = [];
        const tapeIndex = /* @__PURE__ */ new Map([[
          tape[0].bornSeed + "|" + tape[0].bornRC,
          0
        ]]);
        const ensureTape = (index) => {
          while (tapeRows.length <= index) {
            const previous = tape[tapeRows.length];
            const [id, nextSeed] = engine.draw(
              previous.bornSeed,
              false,
              previous.bornRC
            );
            tapeRows.push({
              id: Number(id),
              quality: engine.quality(id),
              allowed: engine.isAllowedAt(id, zizhi)
            });
            tape.push({
              bornSeed: Number(nextSeed),
              bornRC: previous.bornRC + 1
            });
            const next = tape[tape.length - 1];
            tapeIndex.set(
              next.bornSeed + "|" + next.bornRC,
              tape.length - 1
            );
          }
        };
        const tapeCursor = (state) => {
          const key = Number(state.bornSeed) + "|" + Number(state.bornRC);
          while (!tapeIndex.has(key)) {
            ensureTape(tapeRows.length);
          }
          return tapeIndex.get(key);
        };
        const tapeWash = (state, positions) => {
          const kept = [...new Set(
            (positions || []).map(Number)
          )].sort((a, b) => a - b).map(
            (index) => state.talents[index]
          );
          const talents = kept.slice();
          let cursor = tapeCursor(state);
          let born = tape[cursor].bornSeed;
          let luck = state.luckSeed;
          let luckyBefore = state.talLucky;
          let pityActive = luckyBefore >= threshold;
          let newPurple = false;
          let pityPurpleId = null;
          let draws = 0;
          const generatedEvents = [];
          const need = slots - kept.length;
          const dynamicEligibility = Number(
            engine.source && engine.source.roleId
          ) === 1 && typeof engine.allowedForState === "function";
          const allowedForCurrentField = (candidate) => {
            if (!dynamicEligibility) {
              return engine.isAllowedAt(candidate, zizhi);
            }
            const currentState = Object.assign({}, state, {
              zizhi,
              talents: talents.slice()
            });
            const allowedNow = engine.allowedForState(
              currentState,
              zizhi
            );
            return allowedNow && typeof allowedNow.has === "function" ? allowedNow.has(Number(candidate)) : Array.isArray(allowedNow) && allowedNow.map(Number).includes(Number(candidate));
          };
          while (talents.length < slots) {
            let candidate;
            let quality;
            let allowed;
            let fromPity = false;
            if (pityActive) {
              if (luck == null) luck = born;
              [candidate, luck] = engine.draw(luck, true);
              quality = engine.quality(candidate);
              allowed = allowedForCurrentField(candidate);
              fromPity = true;
            } else {
              const row = tapeRows[cursor] || (ensureTape(cursor), tapeRows[cursor]);
              candidate = row.id;
              quality = row.quality;
              allowed = dynamicEligibility ? allowedForCurrentField(candidate) : row.allowed;
              cursor += 1;
              born = tape[cursor].bornSeed;
            }
            draws += 1;
            if (!allowed || talents.includes(candidate)) continue;
            if (quality === 4 && newPurple) continue;
            talents.push(Number(candidate));
            generatedEvents.push({
              id: Number(candidate),
              fromPity,
              luckSeed: fromPity ? luck : null
            });
            if (quality === 4) {
              if (fromPity && pityPurpleId == null) {
                pityPurpleId = Number(candidate);
              }
              newPurple = true;
              pityActive = false;
            }
          }
          return {
            state: {
              bornSeed: Number(born),
              luckSeed: luck,
              bornRC: Number(tape[cursor].bornRC),
              talLucky: newPurple ? 0 : luckyBefore + need,
              zizhi,
              talents
            },
            cost: kept.length ? engine.eat + 2 * kept.length - 1 : engine.eat,
            draws,
            keepIds: kept,
            pityPurpleId,
            generatedEvents
          };
        };
        const washState = useTape ? tapeWash : (state, positions) => engine.wash(state, positions);
        const startWash = Math.max(
          0,
          Number(o.entryWash) || 0
        );
        const startPills = Math.max(
          0,
          Number(o.entryPills) || 0
        );
        const startOrdinaryCount = Math.max(
          0,
          Number(o.entryOrdinaryCount) || 0
        );
        const startLastOrdinary = Number(
          o.entryLastOrdinaryId
        ) || 0;
        const alwaysKeepIds = Array.from(new Set(
          (o.alwaysKeepIds || []).map(Number)
        )).filter((id) => id > 0);
        const prefixActions = Array.isArray(o.entryActions) ? o.entryActions.map((action) => Object.assign({}, action)) : [];
        let frontier = [{
          state: initial,
          wash: startWash,
          pills: startPills,
          ordinaryCount: startOrdinaryCount,
          lastOrdinary: startLastOrdinary,
          jumps: 0,
          repeated: 0,
          activeId: initialHeldId,
          parent: null,
          action: null
        }];
        remember(frontier[0]);
        const keepPositions = (state) => alwaysKeepIds.map((id) => state.talents.indexOf(id)).filter((position) => position >= 0).slice(0, Math.max(0, slots - 1));
        const withKept = (state, positions) => Array.from(new Set(
          keepPositions(state).concat(positions || [])
        )).sort((a, b) => a - b).slice(0, Math.max(0, slots - 1));
        const scan = (state) => {
          const measured = washState(state, keepPositions(state));
          const next = measured.state.talents.slice(
            0,
            Math.max(0, slots - 1)
          );
          const candidates = [];
          for (let position = 0; position < state.talents.length; position++) {
            const id = Number(state.talents[position]);
            if (next.includes(id)) {
              candidates.push({ position, id });
            }
          }
          return { measured, candidates };
        };
        const makeChain = (seed) => {
          const cacheKey = `${zizhi}:${Number(seed)}`;
          const cached = chainCache.get(cacheKey);
          if (cached) {
            metrics.chainCacheHits += 1;
            return cached.slice();
          }
          const chain = [];
          let luck = Number(seed);
          for (let index = 0; index < 4e3 && chain.length < chainLimit; index++) {
            let draw;
            try {
              draw = engine.draw(luck, true);
            } catch (error) {
              break;
            }
            luck = Number(draw[1]);
            const id = Number(draw[0]);
            if (engine.allowed.has(id)) chain.push(id);
          }
          chainCache.set(cacheKey, chain);
          metrics.chainBuilds += 1;
          return chain.slice();
        };
        const actionsForNode = (node) => {
          const actions = [];
          let cursor = node;
          while (cursor && cursor.parent) {
            if (cursor.action) actions.push(
              Object.assign({}, cursor.action)
            );
            cursor = cursor.parent;
          }
          actions.reverse();
          return prefixActions.concat(actions);
        };
        const captureNaturalEntry = (node, result) => {
          if (!stopAtFirstNaturalPurple) return false;
          const event = (result.generatedEvents || []).find(
            (item) => !item.fromPity && engine.quality(Number(item.id)) === 4
          );
          if (!event) return false;
          const actions = actionsForNode(node);
          const key = [
            stateKey(node.state, 0),
            node.wash,
            actions.length
          ].join("|");
          if (!entryKeys.has(key)) {
            entryKeys.add(key);
            entries.push({
              state: Object.assign({}, node.state, {
                talents: node.state.talents.slice()
              }),
              wash: node.wash,
              pills: node.pills,
              ordinaryCount: Number(node.ordinaryCount) || 0,
              lastOrdinary: Number(node.lastOrdinary) || 0,
              actions,
              naturalPurpleId: Number(event.id),
              zizhi
            });
          }
          metrics.entryStates = entries.length;
          return true;
        };
        const record = (node, result) => {
          if (Number(node.pills) > maxPills) return;
          if (result.pityPurpleId == null) return;
          const key = [
            Number(result.pityPurpleId),
            node.wash,
            Number(node.state.luckSeed)
          ].join("|");
          const fullActions = actionsForNode(node);
          const previous = byLanding.get(key);
          const item = {
            zizhi,
            seed: Number(node.state.luckSeed),
            firstPityId: Number(result.pityPurpleId),
            preludeWashes: node.wash,
            preludePills: node.pills,
            ordinaryCount: Number(node.ordinaryCount) || 0,
            lastOrdinary: (() => {
              let id = Number(node.lastOrdinary) || 0;
              for (const event of result.generatedEvents || []) {
                if (event.fromPity) break;
                id = Number(event.id);
              }
              return id;
            })(),
            state: node.state,
            actions: fullActions,
            jumpsUsed: fullActions.filter(
              (action) => !action.longLock
            ).map((action) => Object.assign({}, action)),
            jumpsTo: [node.jumps],
            actualJumps: node.jumps,
            repeatedJumps: node.repeated
          };
          if (!previous || item.preludePills < previous.preludePills || item.preludePills === previous.preludePills && item.preludeWashes < previous.preludeWashes) {
            byLanding.set(key, item);
          }
        };
        while (frontier.length && metrics.expanded < maxStates) {
          const next = [];
          for (const node of frontier) {
            if (node.wash >= maxWashes) continue;
            if (node.pills >= maxPills) {
              metrics.pillPruned += 1;
              continue;
            }
            metrics.expanded += 1;
            const measured = scan(node.state);
            const activePosition = node.activeId ? node.state.talents.indexOf(
              Number(node.activeId)
            ) : -1;
            const activeCandidate = node.activeId ? measured.candidates.find((item) => item.id === Number(node.activeId)) : null;
            const issue = (result, candidate, repeated, lockId) => {
              const ordinaryDelta = (result.generatedEvents || []).filter((event) => !event.fromPity).length;
              const nonPityEvents = (result.generatedEvents || []).filter((event) => !event.fromPity);
              const forcedIds = alwaysKeepIds.filter(
                (id) => node.state.talents.includes(id)
              );
              const actionIds = Array.from(new Set(
                forcedIds.concat(
                  candidate ? [Number(candidate.id)] : lockId ? [Number(lockId)] : []
                )
              ));
              const child = {
                state: result.state,
                wash: node.wash + 1,
                pills: node.pills + (Number(result.cost) || 0),
                ordinaryCount: (Number(node.ordinaryCount) || 0) + ordinaryDelta,
                lastOrdinary: nonPityEvents.length ? Number(nonPityEvents[nonPityEvents.length - 1].id) : Number(node.lastOrdinary) || 0,
                jumps: node.jumps + (candidate ? 1 : 0),
                repeated: node.repeated + (repeated ? 1 : 0),
                activeId: candidate ? Number(candidate.id) : Number(lockId) || 0,
                parent: node,
                action: actionIds.length ? candidate ? {
                  wash: node.wash + 1,
                  id: Number(candidate.id),
                  repeated: !!repeated,
                  lockIds: actionIds
                } : lockId ? {
                  wash: node.wash + 1,
                  id: Number(lockId),
                  longLock: true,
                  lockIds: actionIds
                } : {
                  wash: node.wash + 1,
                  type: "keep",
                  lockIds: actionIds
                } : null
              };
              if (child.pills > maxPills) {
                metrics.pillPruned += 1;
                return;
              }
              metrics.generated += 1;
              const captured = captureNaturalEntry(child, result);
              if (!captured && result.pityPurpleId == null && child.jumps <= maxJump && remember(child)) {
                next.push(child);
              }
              if (!captured) record(child, result);
            };
            if (activeCandidate) {
              const repeated = washState(
                node.state,
                withKept(node.state, [activeCandidate.position])
              );
              metrics.repeatedJumps += 1;
              issue(repeated, activeCandidate, true, 0);
            }
            if (node.activeId && activePosition >= 0) {
              const locked = washState(
                node.state,
                withKept(node.state, [activePosition])
              );
              metrics.longLockWashes += 1;
              issue(locked, null, false, node.activeId);
            }
            if (node.activeId) {
              node.activeId = 0;
              const clearKey = stateKey(node.state, 0);
              if (!bestByState.has(clearKey)) {
                bestByState.set(clearKey, node);
              }
            }
            const unlocked = scan(node.state);
            if (unlocked.measured.pityPurpleId == null) {
              issue(unlocked.measured, null, false, 0);
            } else {
              const normal = {
                state: unlocked.measured.state,
                wash: node.wash + 1,
                pills: node.pills + (Number(unlocked.measured.cost) || 0),
                ordinaryCount: (Number(node.ordinaryCount) || 0) + (unlocked.measured.generatedEvents || []).filter((event) => !event.fromPity).length,
                lastOrdinary: (() => {
                  const events = (unlocked.measured.generatedEvents || []).filter((event) => !event.fromPity);
                  return events.length ? Number(events[events.length - 1].id) : Number(node.lastOrdinary) || 0;
                })(),
                jumps: node.jumps,
                repeated: node.repeated,
                activeId: 0,
                parent: node,
                action: alwaysKeepIds.some(
                  (id) => node.state.talents.includes(id)
                ) ? {
                  wash: node.wash + 1,
                  type: "keep",
                  lockIds: alwaysKeepIds.filter(
                    (id) => node.state.talents.includes(id)
                  )
                } : null
              };
              if (!captureNaturalEntry(
                normal,
                unlocked.measured
              )) {
                record(normal, unlocked.measured);
              }
            }
            for (const candidate of unlocked.candidates) {
              const jumped = washState(
                node.state,
                withKept(node.state, [candidate.position])
              );
              issue(jumped, candidate, false, 0);
            }
            if (allowAnyShortLock) {
              const repeatedIds = new Set(
                unlocked.candidates.map((item) => Number(item.id))
              );
              for (let position = 0; position < node.state.talents.length; position++) {
                const id = Number(node.state.talents[position]);
                if (!(id > 0) || repeatedIds.has(id) || engine.quality(id) >= 4 || engine.isShenmai(id)) continue;
                const result = washState(
                  node.state,
                  withKept(node.state, [position])
                );
                metrics.anyShortLocks += 1;
                issue(result, {
                  id,
                  position
                }, false, 0);
              }
            }
            if (allowBoundaryShortLock && !allowAnyShortLock && node.state.talLucky >= threshold - boundaryLockWindow) {
              const repeatedIds = new Set(
                unlocked.candidates.map((item) => Number(item.id))
              );
              for (let position = 0; position < node.state.talents.length; position++) {
                const id = Number(node.state.talents[position]);
                if (!(id > 0) || repeatedIds.has(id) || engine.quality(id) >= 4 || engine.isShenmai(id)) continue;
                const result = washState(
                  node.state,
                  withKept(node.state, [position])
                );
                metrics.boundaryShortLocks += 1;
                issue(result, {
                  id,
                  position
                }, false, 0);
              }
            }
          }
          frontier = next;
        }
        const seeds = Array.from(byLanding.values()).map((item) => {
          const chain = makeChain(item.seed);
          return Object.assign({}, item, {
            checkpointRaw: checkpointRaw(raw, item.state),
            chain,
            chainCacheKey: `${zizhi}:${item.seed}`
          });
        }).sort(
          (a, b) => a.preludePills - b.preludePills || a.preludeWashes - b.preludeWashes || a.seed - b.seed
        );
        metrics.landingSeeds = seeds.length;
        metrics.elapsedMs = Date.now() - startedAt;
        metrics.truncated = metrics.expanded >= maxStates;
        metrics.uniqueStates = bestByState.size;
        return {
          zizhi,
          slots,
          maxJump,
          complete: !metrics.truncated,
          entries,
          maxUsefulJump: seeds.reduce(
            (value, seed) => Math.max(value, seed.actualJumps),
            -1
          ),
          seeds,
          metrics
        };
      }
      function enumerateJumpSeeds(raw, options) {
        const o = options || {};
        if (o.allowLongLock) {
          return enumerateLongLockSeeds(raw, o);
        }
        if (raw && raw.luck_seed_inited) {
          throw new Error("\u8DF3\u8109\u679A\u4E3E\u8981\u6C42 luck_seed_inited=false");
        }
        const context = o.context || loadAWash();
        const zizhi = Number(o.zizhi) >= 150 ? Number(o.zizhi) : 153;
        const slots = Number(context.ZZ_DATA[String(zizhi)].num_talent);
        const maxJump = Math.max(
          slots,
          Number(o.maxJump) || slots * 60
        );
        const chainLimit = Math.max(
          1,
          Math.min(64, Math.trunc(Number(o.chainLimit) || 15))
        );
        const chainCache = o.chainCache instanceof Map ? o.chainCache : /* @__PURE__ */ new Map();
        const bySeed = /* @__PURE__ */ new Map();
        const seeds = [];
        let maxUsefulJump = -1;
        const metrics = {
          jumpProbes: 0,
          skippedLandingProbes: 0,
          prefixBuilds: 0,
          prefixWashes: 0,
          fullProbeWashes: 0,
          replayedPrefixWashes: 0,
          probedJumps: [],
          chainBuilds: 0,
          chainCacheHits: 0
        };
        const landing = createJumpLandingCursor(
          context,
          raw,
          zizhi,
          maxJump,
          o
        );
        metrics.prefixBuilds = 1;
        const probe = (jumps) => {
          metrics.jumpProbes++;
          metrics.probedJumps.push(jumps);
          const snapshot = landing.advanceTo(jumps);
          if (!snapshot) return null;
          const result = finishJumpSnapshot(
            landing.engine,
            zizhi,
            snapshot,
            o
          );
          if (result) {
            metrics.fullProbeWashes += Number(
              result._probeWashes
            ) || 0;
            delete result._probeWashes;
            result.slots = slots;
          }
          return result;
        };
        const addResult = (jumps, result) => {
          const key = String(result.seed);
          const previous = bySeed.get(key);
          if (previous) return previous;
          const cacheKey = `${zizhi}:${Number(result.seed)}`;
          let chain = chainCache.get(cacheKey);
          if (chain) {
            metrics.chainCacheHits += 1;
          } else {
            chain = [];
            let luck = Number(result.seed);
            for (let index = 0; index < 4e3 && chain.length < chainLimit; index++) {
              let draw;
              try {
                draw = landing.engine.draw(luck, true);
              } catch (error) {
                break;
              }
              luck = Number(draw[1]);
              const id = Number(draw[0]);
              if (landing.engine.allowed.has(id)) chain.push(id);
            }
            chainCache.set(cacheKey, chain);
            metrics.chainBuilds += 1;
          }
          const item = Object.assign({}, result, {
            jumpsTo: [jumps],
            checkpointRaw: checkpointRaw(raw, result.state),
            chain: chain.slice(),
            chainCacheKey: cacheKey
          });
          bySeed.set(key, item);
          seeds.push(item);
          maxUsefulJump = Math.max(maxUsefulJump, jumps);
          return item;
        };
        let cursor = 0;
        let current = probe(cursor);
        if (current) current = addResult(cursor, current);
        let boundaryConfirmed = false;
        while (current && cursor < maxJump) {
          const next = boundaryConfirmed ? cursor + slots : cursor + 1;
          if (next > maxJump) break;
          const result = probe(next);
          if (!result || result.seed === current.seed) {
            if (!boundaryConfirmed) {
              current.jumpsTo.push(next);
              cursor = next;
              continue;
            }
            const tail = Math.min(
              maxJump,
              next + Math.max(8, slots * 2) - 1
            );
            for (let jumps = cursor + 1; jumps <= tail; jumps++) {
              current.jumpsTo.push(jumps);
            }
            break;
          }
          const repeated = bySeed.get(String(result.seed));
          if (repeated && repeated !== current) break;
          for (let jumps = cursor + 1; jumps < next; jumps++) {
            current.jumpsTo.push(jumps);
          }
          current = addResult(next, result);
          boundaryConfirmed = true;
          cursor = next;
        }
        metrics.skippedLandingProbes = Math.max(
          0,
          maxJump + 1 - metrics.jumpProbes
        );
        metrics.prefixWashes = landing.prefixWashes;
        metrics.builtJumps = landing.builtJumps;
        return {
          zizhi,
          slots,
          maxJump,
          maxUsefulJump,
          seeds,
          metrics
        };
      }
      async function searchJumpRoutes(raw, targetIds, options) {
        const o = options || {};
        const context = o.context || loadAWash();
        const fixed = context.WashFixedChain ? context : require_fixed_chain_fixtures().loadFixedChainContext();
        const targets = Array.from(new Set(targetIds.map(Number))).sort((a, b) => a - b);
        const zizhiList = Array.isArray(o.zizhiList) ? o.zizhiList.map(Number) : [153, 154];
        const startedAt = Date.now();
        const chainCache = o.chainCache instanceof Map ? o.chainCache : /* @__PURE__ */ new Map();
        const enumerated = [];
        if (!o.skipEnumeratedSeeds) {
          for (const zizhi of zizhiList) {
            const result = enumerateJumpSeeds(raw, Object.assign({}, o, {
              context,
              zizhi,
              chainCache
            }));
            for (const seed of result.seeds) {
              enumerated.push(Object.assign({}, seed, { zizhi }));
            }
          }
        }
        for (const candidate of o.seedCandidates || []) {
          const zizhi = Number(candidate.zizhi);
          if (!zizhiList.includes(zizhi) || !candidate.checkpointRaw || !Number.isFinite(Number(candidate.seed))) {
            continue;
          }
          enumerated.push(Object.assign({}, candidate, {
            zizhi,
            seed: Number(candidate.seed),
            preludePills: Number(candidate.preludePills != null ? candidate.preludePills : candidate.pills) || 0,
            preludeWashes: Number(candidate.preludeWashes != null ? candidate.preludeWashes : candidate.washes) || 0,
            jumpsTo: Array.isArray(candidate.jumpsTo) ? candidate.jumpsTo.slice() : []
          }));
        }
        const targetOrder = Array.from(new Set(
          (o.targetOrder || targetIds).map(Number)
        ));
        const bySeed = /* @__PURE__ */ new Map();
        for (const item of enumerated) {
          const keptTargetIds = Array.from(new Set(
            (item.keptTargetIds || []).map(Number)
          )).sort((a, b) => a - b);
          const checkpoint = item.checkpointRaw || {};
          const stateKey = item.exchangeReady ? [
            Number(checkpoint.seed) || 0,
            Number(checkpoint.luck_seed) || 0,
            checkpoint.luck_seed_inited ? 1 : 0,
            Number(checkpoint.born_talent_rc) || 0,
            Number(checkpoint.tal_lucky) || 0,
            (checkpoint.talents || []).map((entry) => Number(entry && entry.id != null ? entry.id : entry)).join(",")
          ].join("|") : "";
          const key = `${item.zizhi}:${Number(item.seed)}:${keptTargetIds.join(",")}:${stateKey}`;
          const normalized = Object.assign({}, item, {
            keptTargetIds,
            exchangeReady: !!item.exchangeReady,
            ignoredTargetIds: Array.from(new Set(
              (item.ignoredTargetIds || []).map(Number)
            )),
            targetEvents: (item.targetEvents || []).map(
              (event) => Object.assign({}, event)
            ),
            targetOrder: targetOrder.slice(),
            terminal: !!item.terminal,
            branchKey: (item.branchKey || `keep:${keptTargetIds.join(",")}:${item.terminal ? "terminal" : "search"}`) + (item.exchangeReady ? `:exchange-ready:${stateKey}` : "")
          });
          const previous = bySeed.get(key);
          if (!previous || normalized.preludePills < previous.preludePills || normalized.preludePills === previous.preludePills && normalized.preludeWashes < previous.preludeWashes) {
            bySeed.set(key, normalized);
          }
        }
        const unique = orderTargetBranches(
          Array.from(bySeed.values()),
          targetOrder
        );
        const selected = [];
        const maxSeeds = Number(o.maxSeeds) > 0 ? Number(o.maxSeeds) : unique.length;
        const representedKeepCounts = /* @__PURE__ */ new Set();
        for (const candidate of unique) {
          const keepCount = (candidate.keptTargetIds || []).length;
          if (representedKeepCounts.has(keepCount) || selected.length >= maxSeeds) continue;
          representedKeepCounts.add(keepCount);
          selected.push(candidate);
        }
        for (const candidate of unique) {
          if (selected.length >= maxSeeds) break;
          if (!selected.includes(candidate)) selected.push(candidate);
        }
        const results = [];
        const branchSearchOrder = [];
        const branchGroups = [];
        let sharedUpperBoundPills = Number(o.initialUpperBoundPills) > 0 ? Number(o.initialUpperBoundPills) : 0;
        let best = null;
        let neighborhoodSeedsSearched = 0;
        const keepCounts = Array.from(new Set(selected.map(
          (seed) => (seed.keptTargetIds || []).length
        ))).sort((a, b) => a - b);
        for (const keepCount of keepCounts) {
          const group = selected.filter(
            (seed) => (seed.keptTargetIds || []).length === keepCount
          );
          const groupStart = results.length;
          for (const seed of group) {
            branchSearchOrder.push(seed.branchKey);
            const seedStartedAt = Date.now();
            const keptTargetIds = seed.keptTargetIds || [];
            const searchBudgetPills = sharedUpperBoundPills > 0 ? sharedUpperBoundPills - seed.preludePills : 0;
            const base = {
              zizhi: seed.zizhi,
              jumps: seed.jumpsTo.length ? seed.jumpsTo[0] : null,
              jumpsTo: seed.jumpsTo.slice(),
              actualJumps: Number(seed.actualJumps) || (Array.isArray(seed.actions) ? seed.actions.length : 0),
              seed: seed.seed,
              firstPityId: seed.firstPityId,
              preludeWashes: seed.preludeWashes,
              preludePills: seed.preludePills,
              checkpointRaw: seed.checkpointRaw,
              searchBudgetPills,
              neighborhoodRan: false,
              keptTargetIds,
              ignoredTargetIds: seed.ignoredTargetIds || [],
              targetEvents: seed.targetEvents || [],
              targetOrder: seed.targetOrder || targetOrder,
              branchKey: seed.branchKey,
              terminal: !!seed.terminal,
              heldTargetsVerified: true
            };
            if (sharedUpperBoundPills > 0 && seed.preludePills >= sharedUpperBoundPills) {
              const skipped = Object.assign({}, base, {
                ok: false,
                status: "resource-limited",
                stopReason: "shared-upper-bound",
                route: null,
                initialRoutes: [],
                continuationPills: null,
                continuationWashes: null,
                totalPills: null,
                totalWashes: null,
                exchanges: null,
                metrics: {},
                elapsedMs: Date.now() - seedStartedAt
              });
              results.push(skipped);
              if (typeof o.onSeedResult === "function") {
                try {
                  o.onSeedResult(skipped);
                } catch (error) {
                }
              }
              continue;
            }
            let initialRoutes = [];
            if (seed.terminal) {
              const field = new Set(
                (seed.checkpointRaw.talents || []).map(
                  (item) => Number(item && item.id != null ? item.id : item)
                )
              );
              const complete = targets.every((id) => field.has(id));
              if (complete) {
                const route = {
                  pills: 0,
                  washes: 0,
                  exchanges: 0,
                  steps: [],
                  targetIds: targets.slice(),
                  finalTalents: Array.from(field)
                };
                initialRoutes = [{
                  source: "terminal",
                  steps: [],
                  replay: route,
                  pills: 0,
                  washes: 0,
                  exchanges: 0,
                  heldTargetsVerified: true
                }];
              }
            } else {
              const searched = await fixed.WashFixedChain.solve(
                seed.checkpointRaw,
                targets,
                {
                  budget: searchBudgetPills,
                  pinnedTargetIds: keptTargetIds,
                  requiredHeldIds: keptTargetIds,
                  targetOrder,
                  limits: o.limits || {},
                  runtime: Object.assign(
                    { chainSearch: true },
                    o.runtime || {}
                  ),
                  findInitialRoutes: o.findInitialRoutes || findInitialRoutes
                }
              );
              if (searched.ok && searched.route) {
                initialRoutes = [{
                  source: "awash-internal",
                  steps: searched.route.steps,
                  replay: searched.route,
                  pills: searched.route.pills,
                  washes: searched.route.washes,
                  exchanges: searched.route.exchanges,
                  heldTargetsVerified: true
                }];
              }
            }
            const initial = initialRoutes[0] || null;
            const routePills = initial && initial.replay.pills;
            const routeWashes = initial && initial.replay.washes;
            const summary = Object.assign({}, base, {
              ok: !!initial,
              status: initial ? seed.terminal ? "terminal" : "screened" : "no-route",
              stopReason: initial ? seed.terminal ? "targets-complete" : "initial-route-screened" : "initial-search-no-route",
              route: seed.terminal && initial ? initial.replay : null,
              initialRoutes,
              continuationPills: routePills,
              continuationWashes: routeWashes,
              totalPills: initial ? seed.preludePills + routePills : null,
              totalWashes: initial ? seed.preludeWashes + routeWashes : null,
              exchanges: initial ? initial.replay.exchanges : null,
              heldTargetsVerified: initial ? !!initial.heldTargetsVerified : false,
              metrics: {
                initialSearchElapsedMs: Date.now() - seedStartedAt
              },
              elapsedMs: Date.now() - seedStartedAt
            });
            if (summary.ok && (sharedUpperBoundPills === 0 || summary.totalPills < sharedUpperBoundPills)) {
              sharedUpperBoundPills = summary.totalPills;
            }
            results.push(summary);
            if (typeof o.onSeedResult === "function") {
              try {
                o.onSeedResult(summary);
              } catch (error) {
              }
            }
          }
          const groupResults = results.slice(groupStart);
          let groupBest = groupResults.filter((item) => item.ok).sort(
            (a, b) => a.totalPills - b.totalPills || a.totalWashes - b.totalWashes || a.exchanges - b.exchanges
          )[0] || null;
          if (groupBest && !groupBest.terminal) {
            if (groupBest.keptTargetIds.length) {
              const route = groupBest.initialRoutes[0].replay;
              groupBest.route = route;
              groupBest.continuationPills = route.pills;
              groupBest.continuationWashes = route.washes;
              groupBest.totalPills = groupBest.preludePills + route.pills;
              groupBest.totalWashes = groupBest.preludeWashes + route.washes;
              groupBest.exchanges = route.exchanges;
              groupBest.status = "screened";
              groupBest.stopReason = "pinned-initial-route";
              groupBest.heldTargetsVerified = true;
            } else {
              const neighborhoodStartedAt = Date.now();
              const optimized = fixed.WashFixedChain.optimizeRoutes(
                groupBest.checkpointRaw,
                targets,
                groupBest.initialRoutes,
                {
                  budget: groupBest.continuationPills,
                  limits: o.limits || {},
                  incumbentSearch: o.incumbentSearch,
                  incumbentBeamWidth: o.incumbentBeamWidth,
                  incumbentPasses: o.incumbentPasses,
                  incumbentMaxNodes: o.incumbentMaxNodes,
                  incumbentMaxRuntimeMs: o.incumbentMaxRuntimeMs,
                  optimizerCandidates: o.optimizerCandidates
                }
              );
              neighborhoodSeedsSearched += 1;
              const route = optimized.route;
              groupBest.route = route;
              groupBest.ok = !!optimized.ok && !!route;
              groupBest.status = optimized.status;
              groupBest.stopReason = optimized.stopReason;
              groupBest.continuationPills = route && route.pills;
              groupBest.continuationWashes = route && route.washes;
              groupBest.totalPills = route ? groupBest.preludePills + route.pills : null;
              groupBest.totalWashes = route ? groupBest.preludeWashes + route.washes : null;
              groupBest.exchanges = route && route.exchanges;
              groupBest.metrics = Object.assign(
                {},
                groupBest.metrics,
                optimized.metrics,
                {
                  neighborhoodElapsedMs: Date.now() - neighborhoodStartedAt
                }
              );
              groupBest.neighborhoodRan = true;
            }
          }
          const groupComplete = groupResults.filter(
            (item) => item.ok && item.route
          ).sort(
            (a, b) => a.totalPills - b.totalPills || a.totalWashes - b.totalWashes || a.exchanges - b.exchanges
          )[0] || null;
          if (groupComplete && (!best || groupComplete.totalPills < best.totalPills || groupComplete.totalPills === best.totalPills && groupComplete.totalWashes < best.totalWashes)) {
            best = groupComplete;
          }
          if (best && (sharedUpperBoundPills === 0 || best.totalPills < sharedUpperBoundPills)) {
            sharedUpperBoundPills = best.totalPills;
          }
          branchGroups.push({
            keepCount,
            candidates: group.length,
            successful: groupResults.filter((item) => item.ok).length,
            bestPills: groupComplete && groupComplete.totalPills
          });
        }
        return {
          ok: !!(best && best.ok && best.route),
          best: best && best.ok ? best : null,
          results,
          metrics: {
            elapsedMs: Date.now() - startedAt,
            seedsEnumerated: enumerated.length,
            uniqueSeedCandidates: unique.length,
            totalSeedsSearched: selected.length,
            successfulSeeds: results.filter((item) => item.ok).length,
            neighborhoodSeedsSearched,
            sharedUpperBoundPills: sharedUpperBoundPills || null,
            branchSearchOrder,
            branchGroups
          }
        };
      }
      module.exports = {
        checkpointRaw,
        engineFor,
        enumerateJumpSeeds,
        orderTargetBranches,
        runJumpToFirstPity,
        searchJumpRoutes
      };
    }
  });

  // awash/pity_boundary_frontier.js
  var require_pity_boundary_frontier = __commonJS({
    "awash/pity_boundary_frontier.js"(exports, module) {
      "use strict";
      var J = require_jump_seed_search();
      function cloneState(state) {
        return Object.assign({}, state, {
          talents: (state.talents || []).slice()
        });
      }
      function createRoot(engine, raw, zizhi) {
        const value = Number(zizhi) || 153;
        return {
          state: engine.initialState(
            Object.assign({}, raw, { zizhi: value })
          ),
          wash: 0,
          pills: 0,
          dropCount: 0,
          actions: [],
          naturalPurplesBeforePity: []
        };
      }
      function ordinarySameName(engine, state, generatedEvents) {
        const field = new Set((state.talents || []).map(Number));
        const seen = /* @__PURE__ */ new Set();
        const result = [];
        for (const event of generatedEvents || []) {
          const id = Number(event.id);
          if (!field.has(id) || seen.has(id)) continue;
          if (event.fromPity || engine.quality(id) >= 4 || engine.isShenmai(id)) continue;
          seen.add(id);
          result.push({
            id,
            position: state.talents.indexOf(id),
            name: engine.name(id)
          });
        }
        return result;
      }
      function seekSameNameEvent(engine, input, options) {
        const o = options || {};
        const maxWashes = Math.max(
          1,
          Number(o.maxWashes) || 1200
        );
        const node = Object.assign({}, input, {
          state: cloneState(input.state),
          actions: (input.actions || []).slice(),
          naturalPurplesBeforePity: (input.naturalPurplesBeforePity || []).slice()
        });
        for (let step = 0; step < maxWashes; step++) {
          const state = node.state;
          const result = engine.wash(state, []);
          const washed = Object.assign({}, node, {
            state: result.state,
            wash: node.wash + 1,
            pills: node.pills + (Number(result.cost) || 0),
            naturalPurplesBeforePity: node.naturalPurplesBeforePity.slice()
          });
          let sawPity = false;
          for (const event of result.generatedEvents || []) {
            if (event.fromPity) {
              sawPity = true;
              continue;
            }
            if (!sawPity && engine.quality(Number(event.id)) === 4) {
              washed.naturalPurplesBeforePity.push({
                id: Number(event.id),
                wash: washed.wash
              });
            }
          }
          if (result.pityPurpleId != null) {
            return {
              status: "pity",
              node: washed,
              pityId: Number(result.pityPurpleId),
              seed: Number(washed.state.luckSeed)
            };
          }
          const sameName = ordinarySameName(
            engine,
            state,
            result.generatedEvents
          );
          if (sameName.length) {
            return {
              status: "opportunity",
              node,
              control: {
                state: result.state,
                cost: Number(result.cost) || 0
              },
              sameName
            };
          }
          Object.assign(node, washed);
        }
        return { status: "limit", node };
      }
      function enumerateSameNameEvents(engine, input, options) {
        const o = options || {};
        const maxWashes = Math.max(
          1,
          Number(o.maxWashes) || 1200
        );
        const node = Object.assign({}, input, {
          state: cloneState(input.state),
          naturalPurplesBeforePity: (input.naturalPurplesBeforePity || []).slice()
        });
        const result = [];
        for (let step = 0; node.wash < maxWashes && step < maxWashes; step++) {
          const state = cloneState(node.state);
          const wash = node.wash;
          const pills = node.pills;
          const naturalBefore = node.naturalPurplesBeforePity.slice();
          const control = engine.wash(state, []);
          const sameName = control.pityPurpleId == null ? ordinarySameName(
            engine,
            state,
            control.generatedEvents
          ) : [];
          for (const candidate of sameName) {
            result.push({
              id: candidate.id,
              name: candidate.name,
              position: candidate.position,
              wash: wash + 1,
              cost: Number(control.cost) || 0,
              stateBefore: state,
              washBefore: wash,
              pillsBefore: pills,
              naturalBefore
            });
          }
          node.state = control.state;
          node.wash = wash + 1;
          node.pills = pills + (Number(control.cost) || 0);
          for (const event of control.generatedEvents || []) {
            if (!event.fromPity && engine.quality(Number(event.id)) === 4) {
              node.naturalPurplesBeforePity.push({
                id: Number(event.id),
                wash: node.wash
              });
            }
          }
          if (control.pityPurpleId != null) break;
        }
        return result;
      }
      function swallowCandidate(engine, input, candidate) {
        const node = Object.assign({}, input, {
          naturalPurplesBeforePity: (candidate.naturalBefore || []).slice()
        });
        const result = engine.wash(
          candidate.stateBefore,
          [candidate.position]
        );
        return Object.assign({}, node, {
          state: result.state,
          wash: Number(candidate.washBefore) + 1,
          pills: Number(candidate.pillsBefore) + (Number(result.cost) || 0),
          dropCount: Number(node.dropCount) + 1,
          phaseId: node.phaseId || `${Number(candidate.wash)}:${candidate.id}`,
          actions: (node.actions || []).concat([{
            type: "swallow",
            id: Number(candidate.id),
            name: candidate.name,
            wash: Number(candidate.wash),
            position: Number(candidate.position)
          }])
        });
      }
      function expandSameNameNode(engine, input, options) {
        const o = options || {};
        const node = Object.assign({}, input, {
          state: cloneState(input.state),
          actions: (input.actions || []).slice(),
          naturalPurplesBeforePity: (input.naturalPurplesBeforePity || []).slice()
        });
        const control = engine.wash(node.state, []);
        if (control.pityPurpleId != null) return [];
        const sameName = ordinarySameName(
          engine,
          node.state,
          control.generatedEvents
        );
        if (!sameName.length) return [];
        const children = [Object.assign({}, node, {
          state: control.state,
          wash: node.wash + 1,
          pills: node.pills + (Number(control.cost) || 0),
          parentAction: { type: "no-swallow" }
        })];
        const limit = Math.max(
          1,
          Number(o.maxActionsPerNode) || sameName.length
        );
        for (const candidate of sameName.slice(0, limit)) {
          const position = node.state.talents.indexOf(
            Number(candidate.id)
          );
          if (position < 0) continue;
          const result = engine.wash(node.state, [position]);
          children.push(Object.assign({}, node, {
            state: result.state,
            wash: node.wash + 1,
            pills: node.pills + (Number(result.cost) || 0),
            dropCount: node.dropCount + 1,
            phaseId: node.phaseId || `${node.wash + 1}:${candidate.id}`,
            actions: node.actions.concat([{
              type: "swallow",
              id: Number(candidate.id),
              name: candidate.name,
              wash: node.wash + 1,
              position
            }]),
            parentAction: {
              type: "swallow",
              id: Number(candidate.id)
            }
          }));
        }
        return children;
      }
      function stateKey(state) {
        return [
          Number(state.zizhi) || 0,
          Number(state.bornSeed) || 0,
          state.luckSeed == null ? "-" : Number(state.luckSeed),
          Number(state.bornRC) || 0,
          Number(state.talLucky) || 0,
          (state.talents || []).map(Number).join(",")
        ].join("|");
      }
      function makePityWindowOutcome(node, events, pity) {
        if (!pity || pity.index < 3) {
          return {
            status: "limit",
            node,
            events
          };
        }
        const after = events.slice(pity.index + 1).filter((event) => !event.fromPity);
        if (after.length < 3) {
          return {
            status: "limit",
            node,
            events
          };
        }
        const window = events.slice(pity.index - 3, pity.index + 1).concat(after.slice(0, 3));
        return {
          status: "pity",
          state: pity.state,
          checkpointKey: stateKey(pity.state),
          pityId: Number(window[3].id),
          seed: Number(pity.state.luckSeed),
          washes: pity.wash,
          pills: pity.pills,
          observationWashes: node.wash,
          observationPills: node.pills,
          dropCount: Number(node.dropCount) || 0,
          phaseId: node.phaseId || null,
          actions: node.actions.slice(),
          naturalPurplesBeforePity: node.naturalPurplesBeforePity.slice(),
          window,
          windowKey: window.map(
            (event) => `${event.fromPity ? "P" : "O"}:${event.id}`
          ).join("|")
        };
      }
      function analyzeNode(engine, input, options) {
        const o = options || {};
        const maxWashes = Math.max(
          1,
          Number(o.maxWashes) || 1200
        );
        const node = Object.assign({}, input, {
          state: cloneState(input.state),
          actions: (input.actions || []).slice(),
          naturalPurplesBeforePity: (input.naturalPurplesBeforePity || []).slice()
        });
        const events = [];
        const anchors = [];
        let pityIndex = -1;
        let pityWash = 0;
        let pityPills = 0;
        let pityState = null;
        for (let step = 0; node.wash < maxWashes && step < maxWashes; step++) {
          const inputState = cloneState(node.state);
          const inputWash = node.wash;
          const inputPills = node.pills;
          const naturalBefore = node.naturalPurplesBeforePity.slice();
          const result = engine.wash(node.state, []);
          node.state = result.state;
          node.wash += 1;
          node.pills += Number(result.cost) || 0;
          const sameName = pityIndex < 0 && result.pityPurpleId == null ? ordinarySameName(
            engine,
            inputState,
            result.generatedEvents
          ) : [];
          for (const candidate of sameName) {
            anchors.push({
              id: candidate.id,
              name: candidate.name,
              position: candidate.position,
              wash: node.wash,
              cost: Number(result.cost) || 0,
              stateBefore: inputState,
              washBefore: inputWash,
              pillsBefore: inputPills,
              naturalBefore
            });
          }
          for (const event of result.generatedEvents || []) {
            const item = {
              id: Number(event.id),
              fromPity: !!event.fromPity,
              wash: node.wash
            };
            events.push(item);
            if (item.fromPity && pityIndex < 0) {
              pityIndex = events.length - 1;
              pityWash = node.wash;
              pityPills = node.pills;
              pityState = cloneState(node.state);
            } else if (!item.fromPity && engine.quality(item.id) === 4 && pityIndex < 0) {
              node.naturalPurplesBeforePity.push({
                id: item.id,
                wash: item.wash
              });
            }
          }
          if (pityIndex >= 0) {
            const after = events.slice(pityIndex + 1).filter((event) => !event.fromPity);
            if (after.length >= 3) break;
          }
        }
        return {
          outcome: makePityWindowOutcome(node, events, {
            index: pityIndex,
            wash: pityWash,
            pills: pityPills,
            state: pityState
          }),
          anchors
        };
      }
      function finishToPityWindow(engine, input, options) {
        return analyzeNode(engine, input, options).outcome;
      }
      function buildBoundaryChains(input, slots) {
        const step = Math.max(1, Number(slots) || 0);
        const byResult = /* @__PURE__ */ new Map();
        for (const item of input || []) {
          if (!item || !(Number(item.dropCount) >= 0)) continue;
          const key = [
            Number(item.dropCount),
            String(item.phaseId || ""),
            String(item.windowKey || ""),
            Number(item.pityId) || 0,
            Number(item.seed) || 0,
            String(item.checkpointKey || "")
          ].join("|");
          const previous = byResult.get(key);
          if (!previous || Number(item.pills) < Number(previous.pills) || Number(item.pills) === Number(previous.pills) && Number(item.washes) < Number(previous.washes)) {
            byResult.set(key, item);
          }
        }
        const byPhase = /* @__PURE__ */ new Map();
        for (const item of byResult.values()) {
          const phaseId = String(item.phaseId || "");
          if (!phaseId || Number(item.dropCount) <= 0) continue;
          if (!byPhase.has(phaseId)) byPhase.set(phaseId, []);
          byPhase.get(phaseId).push(item);
        }
        const chains = [];
        for (const [phaseId, items] of byPhase) {
          items.sort(
            (a, b) => Number(a.dropCount) - Number(b.dropCount) || Number(a.pills) - Number(b.pills) || Number(a.washes) - Number(b.washes)
          );
          const byOffset = /* @__PURE__ */ new Map();
          for (const item of items) {
            const offset2 = Number(item.dropCount);
            if (!byOffset.has(offset2)) byOffset.set(offset2, []);
            byOffset.get(offset2).push(item);
          }
          let offset = Number(items[0].dropCount);
          const points = [];
          while (byOffset.has(offset)) {
            points.push(...byOffset.get(offset));
            offset += step;
          }
          if (!points.length) continue;
          chains.push({
            phaseId,
            startOffset: Number(points[0].dropCount),
            step,
            points,
            seeds: Array.from(new Set(points.map(
              (item) => Number(item.seed)
            ))),
            minPills: points.reduce(
              (value, item) => Math.min(value, Number(item.pills) || 0),
              Infinity
            )
          });
        }
        return chains.sort(
          (a, b) => a.startOffset - b.startOffset || a.phaseId.localeCompare(b.phaseId)
        );
      }
      function searchTargetLanding(engine, raw, target, options) {
        const o = options || {};
        const targetWash = Number(target && target.wash);
        const targetPityId = Number(target && target.pityId);
        if (!(targetWash > 1) || !targetPityId) {
          return {
            ok: false,
            stopReason: "invalid-target",
            actions: []
          };
        }
        const initial = engine.initialState(raw);
        const zizhi = Number(initial.zizhi);
        const slots = typeof engine.slotCountFor === "function" ? engine.slotCountFor(zizhi) : (initial.talents || []).length;
        const threshold = Number(engine.pity != null ? engine.pity : engine.ruleFor(zizhi).pity);
        const initialTalLucky = Number(initial.talLucky) || 0;
        const targetLocks = Math.max(
          0,
          slots * (targetWash - 1) - Math.max(0, threshold - initialTalLucky)
        );
        const beamWidth = Math.max(
          1,
          Number(o.beamWidth) || 5e3
        );
        const maxExpanded = Math.max(
          1,
          Number(o.maxExpanded) || 2e6
        );
        const maxRuntimeMs = Math.max(
          1,
          Number(o.maxRuntimeMs) || 3e5
        );
        const startedAt = Date.now();
        let frontier = [{
          state: initial,
          locks: 0,
          wash: 0,
          parent: null,
          action: null
        }];
        const visited = /* @__PURE__ */ new Set();
        let expanded = 0;
        let solution = null;
        for (let wash = 1; wash <= targetWash && !solution && expanded < maxExpanded && Date.now() - startedAt < maxRuntimeMs; wash++) {
          const next = /* @__PURE__ */ new Map();
          for (const node of frontier) {
            if (expanded >= maxExpanded) break;
            expanded += 1;
            const choices = Array.from(new Set(
              (node.state.talents || []).map(Number)
            )).filter((id) => id > 0 && engine.quality(id) < 4 && !engine.isShenmai(id)).map((id) => ({
              id,
              position: node.state.talents.indexOf(id)
            }));
            for (const choice of [null].concat(choices)) {
              const locks = node.locks + (choice ? 1 : 0);
              const remaining = targetWash - (wash - 1);
              if (locks > targetLocks) continue;
              if (locks + remaining < targetLocks) continue;
              const result = engine.wash(
                node.state,
                choice ? [choice.position] : []
              );
              const child = {
                state: result.state,
                locks,
                wash,
                parent: node,
                action: choice ? {
                  wash,
                  type: "jump",
                  id: choice.id,
                  name: engine.name(choice.id)
                } : null
              };
              if (result.pityPurpleId != null) {
                if (wash === targetWash && Number(result.pityPurpleId) === targetPityId) {
                  solution = child;
                  break;
                }
                continue;
              }
              const key = [
                wash,
                locks,
                child.state.bornSeed,
                child.state.luckSeed == null ? "-" : child.state.luckSeed,
                child.state.bornRC,
                child.state.talLucky
                // Shortcut: field variants sharing RNG/progress are
                // collapsed for speed. Restore field when exhaustiveness matters.
              ].join("|");
              if (visited.has(key)) continue;
              visited.add(key);
              next.set(key, child);
            }
            if (solution) break;
          }
          frontier = Array.from(next.values()).slice(0, beamWidth);
        }
        const actions = [];
        let cursor = solution;
        while (cursor && cursor.parent) {
          if (cursor.action) actions.push(cursor.action);
          cursor = cursor.parent;
        }
        actions.reverse();
        return {
          ok: !!solution,
          elapsedMs: Date.now() - startedAt,
          expanded,
          truncated: expanded >= maxExpanded || Date.now() - startedAt >= maxRuntimeMs,
          stateMode: "collapsed-field",
          targetWash,
          targetPityId,
          targetLocks,
          usedLocks: solution ? solution.locks : null,
          seed: solution ? Number(solution.state.luckSeed) : null,
          pityId: solution ? targetPityId : null,
          wash: solution ? solution.wash : null,
          pills: solution ? (Number(engine.eat) || 0) * solution.wash + solution.locks : null,
          actions,
          state: solution ? solution.state : null,
          checkpointRaw: solution ? J.checkpointRaw(raw, solution.state) : null
        };
      }
      function discoverBoundaryLandings(raw, options) {
        const o = options || {};
        const context = o.context || require_context().loadAWash();
        const zizhiList = Array.isArray(o.zizhiList) ? o.zizhiList.map(Number) : [153, 154];
        const maxStates = Math.max(
          1,
          Number(o.maxStates) || 200
        );
        const maxWashes = Math.max(
          1,
          Number(o.maxWashes) || 1200
        );
        const maxPills = Number(o.upperBoundPills || o.maxPills) > 0 ? Number(o.upperBoundPills || o.maxPills) : Infinity;
        const startedAt = Date.now();
        const results = /* @__PURE__ */ new Map();
        const landingSeeds = [];
        const metrics = {
          searchMode: "boundary-landing",
          expandedStates: 0,
          uniqueNodes: 0,
          effectiveSwallows: 0,
          budgetPruned: 0,
          anchorCandidatesScanned: 0,
          duplicateResults: 0,
          layersExplored: 0,
          queueSorts: 0,
          deduplicatedChildren: 0,
          analysisPasses: 0,
          landingSeeds: 0,
          landingSearches: 0,
          landingByZizhi: {},
          byZizhi: []
        };
        let truncated = false;
        const requestedZizhi = new Set(zizhiList);
        for (const target of o.landingTargets || []) {
          const zizhi = Number(target.zizhi) || Number(zizhiList[0]);
          if (!requestedZizhi.has(zizhi)) continue;
          metrics.landingSearches += 1;
          metrics.landingByZizhi[zizhi] = (metrics.landingByZizhi[zizhi] || 0) + 1;
          const engine = J.engineFor(context, raw, zizhi);
          const searched = searchTargetLanding(
            engine,
            Object.assign({}, raw, { zizhi }),
            target,
            {
              beamWidth: o.landingBeamWidth,
              maxExpanded: o.landingMaxExpanded,
              maxRuntimeMs: o.landingMaxRuntimeMs
            }
          );
          if (searched.ok && (!Number.isFinite(maxPills) || Number(searched.pills) < maxPills)) {
            landingSeeds.push(Object.assign({}, searched, {
              zizhi,
              source: "landing-search"
            }));
          } else if (searched.ok) {
            metrics.budgetPruned += 1;
            truncated = true;
          }
          truncated = truncated || searched.truncated;
        }
        metrics.landingSeeds = landingSeeds.length;
        for (const zizhi of zizhiList) {
          const slots = Number(
            context.ZZ_DATA[String(zizhi)].num_talent
          );
          const maxDrops = Math.max(
            1,
            Number(o.maxDrops) || slots * 8
          );
          const engine = J.engineFor(context, raw, zizhi);
          const root = createRoot(engine, raw, zizhi);
          let frontier = [root];
          const seen = /* @__PURE__ */ new Set();
          let processed = 0;
          let ziTruncated = false;
          let ziBudgetPruned = 0;
          const addResult = (item) => {
            if (!item || item.status !== "pity") return;
            const key = [
              Number(item.dropCount),
              item.windowKey,
              Number(item.pityId),
              Number(item.seed),
              item.checkpointKey
            ].join("|");
            const previous = results.get(key);
            if (previous) {
              metrics.duplicateResults += 1;
              if (Number(item.pills) >= Number(previous.pills) && Number(item.washes) >= Number(previous.washes)) {
                return;
              }
            }
            results.set(key, Object.assign({}, item, {
              zizhi,
              slots
            }));
          };
          let queuedStates = 0;
          for (let layer = 0; frontier.length && layer <= maxDrops && processed < maxStates; layer++) {
            frontier.sort(
              (a, b) => Number(a.dropCount) - Number(b.dropCount) || Number(a.pills) - Number(b.pills) || Number(a.wash) - Number(b.wash)
            );
            metrics.layersExplored += 1;
            metrics.queueSorts += 1;
            const next = /* @__PURE__ */ new Map();
            for (const node of frontier) {
              if (processed >= maxStates) {
                ziTruncated = true;
                break;
              }
              const nodeKey = [
                zizhi,
                stateKey(node.state),
                Number(node.dropCount)
              ].join("|");
              if (seen.has(nodeKey)) continue;
              seen.add(nodeKey);
              processed += 1;
              metrics.expandedStates += 1;
              const analysis = analyzeNode(engine, node, {
                maxWashes
              });
              metrics.analysisPasses += 1;
              if (analysis.outcome && Number(analysis.outcome.pills) < maxPills) {
                addResult(analysis.outcome);
              } else if (analysis.outcome) {
                metrics.budgetPruned += 1;
                ziBudgetPruned += 1;
                ziTruncated = true;
              }
              const anchors = analysis.anchors;
              metrics.anchorCandidatesScanned += anchors.length;
              for (const candidate of anchors) {
                const child = swallowCandidate(
                  engine,
                  node,
                  candidate
                );
                if (Number(child.dropCount) > maxDrops) {
                  ziTruncated = true;
                  continue;
                }
                if (Number(child.pills) >= maxPills) {
                  metrics.budgetPruned += 1;
                  ziBudgetPruned += 1;
                  ziTruncated = true;
                  continue;
                }
                metrics.effectiveSwallows += 1;
                const childKey = [
                  zizhi,
                  stateKey(child.state),
                  Number(child.dropCount)
                ].join("|");
                const previous = next.get(childKey);
                if (!previous || Number(child.pills) < Number(previous.pills) || Number(child.pills) === Number(previous.pills) && Number(child.wash) < Number(previous.wash)) {
                  next.set(childKey, child);
                } else {
                  metrics.deduplicatedChildren += 1;
                }
              }
            }
            frontier = Array.from(next.values());
            queuedStates = frontier.length;
            if (processed >= maxStates && frontier.length) {
              ziTruncated = true;
            }
          }
          if (frontier.length) {
            ziTruncated = true;
            queuedStates = frontier.length;
          }
          if (processed >= maxStates) {
            ziTruncated = true;
          }
          truncated = truncated || ziTruncated;
          metrics.uniqueNodes += seen.size;
          metrics.byZizhi.push({
            zizhi,
            slots,
            expandedStates: processed,
            queuedStates,
            budgetPruned: ziBudgetPruned,
            truncated: ziTruncated
          });
        }
        const list = Array.from(results.values());
        const chains = [];
        for (const zizhi of zizhiList) {
          const slots = Number(
            context.ZZ_DATA[String(zizhi)].num_talent
          );
          const ziResults = list.filter(
            (item) => Number(item.zizhi) === Number(zizhi)
          );
          for (const chain of buildBoundaryChains(ziResults, slots)) {
            chains.push(Object.assign({ zizhi, slots }, chain));
          }
        }
        metrics.elapsedMs = Date.now() - startedAt;
        metrics.uniqueResults = list.length;
        metrics.uniqueSeeds = new Set(list.map(
          (item) => `${item.zizhi}:${item.seed}`
        )).size;
        metrics.minPreludePills = list.reduce(
          (value, item) => Math.min(value, Number(item.pills) || 0),
          Infinity
        );
        return {
          ok: list.length > 0 || landingSeeds.length > 0,
          results: list,
          landingSeeds,
          chains,
          metrics,
          truncated
        };
      }
      module.exports = {
        createRoot,
        seekSameNameEvent,
        enumerateSameNameEvents,
        swallowCandidate,
        expandSameNameNode,
        analyzeNode,
        finishToPityWindow,
        buildBoundaryChains,
        searchTargetLanding,
        discoverBoundaryLandings
      };
    }
  });

  // awash/pity_interval_seeder.js
  var require_pity_interval_seeder = __commonJS({
    "awash/pity_interval_seeder.js"(exports, module) {
      "use strict";
      var J = require_jump_seed_search();
      function chainFromSeed(engine, seed) {
        const chain = [];
        let luck = Number(seed);
        for (let index = 0; index < 15; index++) {
          const [id, next] = engine.draw(luck, true);
          chain.push({
            id,
            allowed: engine.allowed.has(id),
            nextSeed: next
          });
          luck = next;
        }
        return chain;
      }
      function replayInterval(raw, entry, seed, options, conflict) {
        const o = options || {};
        const zizhi = Number(seed.zizhi || entry.zizhi);
        const engine = J.engineFor(o.context, raw, zizhi);
        let state = Object.assign({}, entry.state, {
          talents: entry.state.talents.slice(),
          zizhi
        });
        const actions = seed.actions || [];
        const byWash = /* @__PURE__ */ new Map();
        for (const action of actions) {
          byWash.set(Number(action.wash), action);
        }
        const keepIds = seed.branchKeepIds || [];
        let ordinaryCount = Number(entry.ordinaryCount) || 0;
        let lastOrdinary = Number(entry.lastOrdinary) || 0;
        let pills = Number(entry.pills) || 0;
        let attempted = false;
        for (let wash = Number(entry.wash) + 1; wash <= Number(seed.preludeWashes); wash++) {
          const action = byWash.get(wash);
          const lockIds = keepIds.filter(
            (id) => state.talents.includes(id)
          );
          if (action) {
            if (Number.isInteger(action.position)) {
              if (state.talents[action.position] != null) {
                lockIds.push(Number(
                  state.talents[action.position]
                ));
              }
            } else if (action.id != null) {
              lockIds.push(Number(action.id));
            }
            for (const id of action.lockIds || []) {
              lockIds.push(Number(id));
            }
          }
          if (conflict && Number(conflict.wash) === wash && state.talents.includes(Number(conflict.id))) {
            lockIds.push(Number(conflict.id));
            attempted = true;
          }
          const positions = Array.from(new Set(lockIds)).map((id) => state.talents.indexOf(id)).filter((position) => position >= 0).sort((a, b) => a - b);
          if (positions.length >= state.talents.length) {
            return { ok: false, attempted };
          }
          const result = engine.wash(state, positions);
          state = result.state;
          pills += Number(result.cost) || 0;
          const events = result.generatedEvents || [];
          for (let index = 0; index < events.length; index++) {
            const event = events[index];
            if (event.fromPity) {
              let after = 0;
              for (let next = index + 1; next < events.length; next++) {
                if (!events[next].fromPity) {
                  after = Number(events[next].id);
                  break;
                }
              }
              return {
                ok: true,
                attempted,
                state,
                seed: Number(state.luckSeed),
                pityId: Number(event.id),
                pills,
                landingKey: [
                  ordinaryCount,
                  lastOrdinary,
                  after,
                  Number(event.id)
                ].join("|")
              };
            }
            ordinaryCount += 1;
            lastOrdinary = Number(event.id);
          }
        }
        return { ok: false, attempted };
      }
      function subsets(ids) {
        const result = [];
        for (let mask = 0; mask < 1 << ids.length; mask++) {
          const choice = [];
          for (let index = 0; index < ids.length; index++) {
            if (mask & 1 << index) choice.push(ids[index]);
          }
          result.push(choice);
        }
        return result;
      }
      function withConflictAction(actions, wash, id) {
        const result = [];
        let found = false;
        for (const action of actions) {
          if (Number(action.wash) !== Number(wash)) {
            result.push(Object.assign({}, action));
            continue;
          }
          found = true;
          result.push(Object.assign({}, action, {
            lockIds: Array.from(new Set(
              (action.lockIds || []).map(Number).concat([id])
            ))
          }));
        }
        if (!found) {
          result.push({
            wash: Number(wash),
            type: "conflict",
            id,
            lockIds: [id]
          });
        }
        return result.sort((a, b) => Number(a.wash) - Number(b.wash));
      }
      function minimizeSeedActions(raw, entry, input, options) {
        const o = options || {};
        let candidate = Object.assign({}, input, {
          preludeWashes: Number(
            input.preludeWashes || input.washes || input.pityWash
          ),
          preludePills: Number(
            input.preludePills != null ? input.preludePills : input.pills
          ),
          actions: (input.actions || []).map(
            (action) => Object.assign({}, action)
          )
        });
        let replay = replayInterval(raw, entry, candidate, o, null);
        if (!replay.ok) return candidate;
        const targetField = replay.state.talents.map(Number).sort((a, b) => a - b).join(",");
        const prefixLength = (entry.actions || []).length;
        let changed = true;
        while (changed) {
          changed = false;
          for (let index = prefixLength; index < candidate.actions.length; index++) {
            const actions = candidate.actions.slice(0, index).concat(candidate.actions.slice(index + 1));
            const trialSeed = Object.assign({}, candidate, { actions });
            const trial = replayInterval(
              raw,
              entry,
              trialSeed,
              o,
              null
            );
            if (!trial.ok || Number(trial.seed) !== Number(replay.seed) || trial.state.talents.map(Number).sort((a, b) => a - b).join(",") !== targetField) {
              continue;
            }
            candidate.actions = actions;
            replay = trial;
            changed = true;
            break;
          }
        }
        const engine = J.engineFor(
          o.context,
          raw,
          Number(candidate.zizhi || entry.zizhi)
        );
        candidate.actions = replay.ok ? candidate.actions : input.actions;
        candidate.intervalActions = candidate.actions.slice(prefixLength);
        candidate.pills = Number(replay.pills) || 0;
        candidate.preludePills = candidate.pills;
        candidate.washes = Number(candidate.preludeWashes) || Number(input.washes) || Number(entry.wash);
        candidate.state = replay.state;
        candidate.checkpointRaw = J.checkpointRaw(raw, replay.state);
        candidate.landingKey = replay.landingKey;
        candidate.chain = chainFromSeed(engine, replay.seed);
        candidate.seed = replay.seed;
        candidate.pityId = replay.pityId;
        candidate.firstPityId = replay.pityId;
        candidate.prefixMinimized = true;
        return candidate;
      }
      function enumeratePityIntervalSeeds(raw, entry, options) {
        const o = options || {};
        const entryIds = new Set(
          (entry.state.talents || []).map(Number)
        );
        const requiredKeepIds = Array.from(new Set(
          (o.requiredKeepIds || []).map(Number)
        ));
        if (requiredKeepIds.some((id) => !entryIds.has(id))) {
          return {
            complete: true,
            seeds: [],
            metrics: {
              preserveChoices: 0,
              rawSeeds: 0,
              uniqueSeeds: 0
            }
          };
        }
        const optionalIds = Array.from(new Set(
          (o.preserveIds || []).map(Number)
        )).filter(
          (id) => entryIds.has(id) && !requiredKeepIds.includes(id)
        );
        const choices = subsets(optionalIds).map(
          (choice) => requiredKeepIds.concat(choice)
        );
        const seeds = /* @__PURE__ */ new Map();
        let rawSeeds = 0;
        let complete = true;
        let minimizedSeeds = 0;
        let removedActions = 0;
        const choiceMetrics = [];
        let conflictAttempts = 0;
        let conflictAccepted = 0;
        for (const choice of choices) {
          const result = J.enumerateJumpSeeds(raw, Object.assign(
            {},
            o,
            {
              entryState: entry.state,
              entryWash: entry.wash,
              entryPills: entry.pills,
              entryOrdinaryCount: entry.ordinaryCount,
              entryLastOrdinaryId: entry.lastOrdinary,
              entryActions: entry.actions || [],
              zizhi: Number(entry.zizhi),
              initialHeldIds: choice,
              alwaysKeepIds: choice,
              allowLongLock: true,
              allowAnyShortLock: o.allowAnyShortLock === true,
              allowBoundaryShortLock: o.allowBoundaryShortLock !== false,
              boundaryLockWindow: Number(o.boundaryLockWindow) || 6,
              maxPills: Number(o.upperBoundPills) > 0 ? Number(o.upperBoundPills) : 0,
              useTape: o.useTape !== false,
              stopAtFirstNaturalPurple: false
            }
          ));
          complete = complete && result.complete !== false;
          rawSeeds += result.seeds.length;
          choiceMetrics.push({
            keepIds: choice.slice(),
            seeds: result.seeds.length,
            metrics: result.metrics
          });
          for (const seed of result.seeds) {
            const keptIds = choice.filter(
              (id) => seed.state.talents.includes(id)
            );
            if (keptIds.length !== choice.length) continue;
            if (requiredKeepIds.some(
              (id) => !seed.state.talents.includes(id)
            )) continue;
            const key = [
              Number(seed.seed),
              Number(seed.firstPityId),
              Number(seed.preludeWashes)
            ].join("|");
            const candidate = Object.assign({}, seed, {
              keptIds,
              branchKeepIds: choice.slice(),
              keptTargetIds: choice.filter(
                (id) => (o.targetIds || []).map(Number).includes(id)
              ),
              pills: Number(seed.preludePills) || 0,
              washes: Number(seed.preludeWashes) || 0,
              pityId: Number(seed.firstPityId),
              intervalActions: seed.actions.slice(
                (entry.actions || []).length
              )
            });
            const previous = seeds.get(key);
            if (!previous || candidate.preludePills < previous.preludePills) {
              seeds.set(key, candidate);
            }
          }
        }
        if (o.minimizeSeedActions === true) {
          const bySeed = /* @__PURE__ */ new Map();
          for (const seed of seeds.values()) {
            const value = Number(seed.seed);
            const previous = bySeed.get(value);
            if (!previous || Number(seed.preludePills) < Number(previous.preludePills)) {
              bySeed.set(value, seed);
            }
          }
          seeds.clear();
          const maxActions = Math.max(
            0,
            Number(o.minimizeMaxActions) || 64
          );
          for (const seed of bySeed.values()) {
            const originalCount = (seed.actions || []).length;
            const minimized = originalCount <= maxActions ? minimizeSeedActions(raw, entry, seed, o) : seed;
            const key = [
              Number(minimized.seed),
              Number(minimized.firstPityId),
              Number(minimized.preludeWashes || minimized.washes)
            ].join("|");
            seeds.set(key, minimized);
            minimizedSeeds += 1;
            removedActions += Math.max(
              0,
              originalCount - minimized.actions.length
            );
          }
        }
        const conflictIds = Array.from(new Set(
          (o.conflictIds || []).map(Number)
        )).filter((id) => id > 0);
        let baseSeeds;
        if (conflictIds.length) {
          const landingSeeds = /* @__PURE__ */ new Map();
          for (const seed of seeds.values()) {
            const replay = replayInterval(raw, entry, seed, o, null);
            if (!replay.ok) continue;
            seed.landingKey = replay.landingKey;
            const key = [
              Number(seed.seed),
              replay.landingKey,
              seed.keptIds.slice().sort((a, b) => a - b).join(",")
            ].join("|");
            const previous = landingSeeds.get(key);
            if (!previous || Number(seed.preludePills) < Number(previous.preludePills)) {
              landingSeeds.set(key, seed);
            }
          }
          baseSeeds = Array.from(landingSeeds.values());
          const conflictWashOffset = Number.isFinite(
            Number(o.conflictWashOffset)
          ) ? Number(o.conflictWashOffset) : -1;
          for (const seed of baseSeeds) {
            if (!seed.landingKey) continue;
            const conflictWash = Number(seed.preludeWashes) + conflictWashOffset;
            for (const conflictId of conflictIds) {
              const replayed = replayInterval(raw, entry, seed, {
                context: o.context
              }, {
                wash: conflictWash,
                id: conflictId
              });
              if (!replayed.attempted) continue;
              conflictAttempts += 1;
              if (!replayed.ok || replayed.landingKey !== seed.landingKey || Number(replayed.seed) === Number(seed.seed)) {
                continue;
              }
              const zizhi = Number(seed.zizhi || entry.zizhi);
              const engine = J.engineFor(o.context, raw, zizhi);
              const conflictSeed = Object.assign({}, seed, {
                seed: replayed.seed,
                pityPurpleId: replayed.pityId,
                firstPityId: replayed.pityId,
                preludePills: replayed.pills,
                pills: replayed.pills,
                washes: Number(seed.preludeWashes) || 0,
                pityId: replayed.pityId,
                keptTargetIds: (seed.keptIds || []).filter(
                  (id) => (o.targetIds || []).map(Number).includes(id)
                ),
                state: replayed.state,
                checkpointRaw: J.checkpointRaw(
                  raw,
                  replayed.state
                ),
                chain: chainFromSeed(engine, replayed.seed),
                landingKey: replayed.landingKey,
                conflictId,
                actions: withConflictAction(
                  seed.actions,
                  conflictWash,
                  conflictId
                )
              });
              conflictSeed.intervalActions = conflictSeed.actions.slice(
                (entry.actions || []).length
              );
              const key = [
                conflictSeed.seed,
                conflictSeed.firstPityId,
                conflictSeed.preludeWashes,
                conflictSeed.landingKey
              ].join("|");
              if (!seeds.has(key)) {
                seeds.set(key, conflictSeed);
                conflictAccepted += 1;
              }
            }
          }
        } else {
          baseSeeds = Array.from(seeds.values());
        }
        const finalSeeds = /* @__PURE__ */ new Map();
        for (const seed of seeds.values()) {
          const key = [
            Number(seed.seed),
            seed.landingKey || "",
            (seed.keptIds || []).slice().sort((a, b) => a - b).join(",")
          ].join("|");
          const previous = finalSeeds.get(key);
          if (!previous || Number(seed.preludePills) < Number(previous.preludePills)) {
            finalSeeds.set(key, seed);
          }
        }
        baseSeeds = Array.from(finalSeeds.values());
        return {
          complete,
          seeds: baseSeeds,
          metrics: {
            preserveChoices: choices.length,
            rawSeeds,
            uniqueSeeds: baseSeeds.length,
            minimizedSeeds,
            removedActions,
            conflictAttempts,
            conflictAccepted,
            choices: choiceMetrics
          }
        };
      }
      module.exports = {
        enumeratePityIntervalSeeds,
        minimizeSeedActions
      };
    }
  });

  // awash-shim:/Users/cunses/Documents/ChatGPT/guanxing/awash/browser/node_shims.js?export=fs
  var require_node_shims5 = __commonJS({
    "awash-shim:/Users/cunses/Documents/ChatGPT/guanxing/awash/browser/node_shims.js?export=fs"(exports, module) {
      module.exports = require_node_shims().fs;
    }
  });

  // awash/pity_seed_frontier.js
  var require_pity_seed_frontier = __commonJS({
    "awash/pity_seed_frontier.js"(exports, module) {
      "use strict";
      var crypto = require_node_shims2();
      var path = require_node_shims3();
      var { Worker } = require_node_shims4();
      var U = require_node_shims();
      var J = require_jump_seed_search();
      var BoundaryFrontier = require_pity_boundary_frontier();
      var Sequence = require_sequence();
      var IntervalSeeder = require_pity_interval_seeder();
      var { loadAWash } = require_context();
      var FRONTIER_WORKER = path.join(
        "",
        "pity_frontier_worker.js"
      );
      var FRONTIER_CACHE_VERSION = "2026-11-25-v3";
      function frontierCacheKey(raw, options) {
        const o = options || {};
        const payload = {
          version: FRONTIER_CACHE_VERSION,
          raw,
          targetIds: (o.targetIds || []).map(Number),
          targetOrder: (o.targetOrder || o.targetIds || []).map(Number),
          zizhiList: (o.zizhiList || [153, 154]).map(Number),
          maxRounds: Number(o.maxRounds) || 4,
          boundarySpan: Number(o.boundarySpan) || 16,
          maxSeeds: Number(o.maxSeeds) || 500,
          maxWashes: Number(o.maxWashes) || 6e3,
          maxStates: Number(o.maxStates) || 5e5,
          maxJump: Number(o.maxJump) || 0,
          upperBoundPills: Number(o.upperBoundPills) || 0,
          allowLongLock: o.allowLongLock === true,
          intervalSeeder: o.intervalSeeder === true,
          intervalPreserveIds: (o.intervalPreserveIds || []).map(Number),
          intervalRequiredKeepIds: (o.intervalRequiredKeepIds || []).map(Number),
          legacyMaxStates: Number(o.legacyMaxStates) || 200,
          legacyMaxRounds: Number(o.legacyMaxRounds) || 1
        };
        return crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
      }
      function buildBoundaryEntry(context, raw, zizhi, stopWash, keepIds) {
        const engine = J.engineFor(context, raw, zizhi);
        let state = engine.initialState(raw);
        let pills = 0;
        let ordinaryCount = 0;
        let lastOrdinary = 0;
        const wanted = new Set((keepIds || []).map(Number));
        for (let wash = 1; wash <= stopWash; wash++) {
          const positions = state.talents.map(Number).map((id, position) => wanted.has(id) ? position : -1).filter((position) => position >= 0).sort((a, b) => a - b);
          const result = engine.wash(state, positions);
          state = result.state;
          pills += Number(result.cost) || 0;
          for (const event of result.generatedEvents || []) {
            if (event.fromPity) continue;
            ordinaryCount += 1;
            lastOrdinary = Number(event.id);
          }
        }
        return {
          state,
          wash: stopWash,
          pills,
          ordinaryCount,
          lastOrdinary,
          actions: [],
          keepIds: Array.from(wanted),
          naturalPurpleId: lastOrdinary,
          zizhi
        };
      }
      function discoverIntervalPitySeeds(raw, options) {
        const o = options || {};
        const context = o.context || loadAWash();
        const zizhiList = Array.isArray(o.zizhiList) ? o.zizhiList.map(Number) : [153, 154];
        const targetIds = Array.from(new Set(
          (o.targetIds || []).map(Number)
        ));
        const merged = /* @__PURE__ */ new Map();
        const byZizhi = [];
        let complete = true;
        const startedAt = Date.now();
        for (const zizhi of zizhiList) {
          const rawForZi = Object.assign({}, raw, { zizhi });
          const sequence = Sequence.readSequence(rawForZi, {
            context,
            zi: zizhi,
            count: Math.max(40, Number(o.count) || 0)
          });
          const first = sequence.seq[0];
          if (!first) {
            complete = false;
            byZizhi.push({
              zizhi,
              entries: 0,
              seeds: 0,
              error: "no-purple-sequence"
            });
            continue;
          }
          const firstPityIndex = sequence.seq.findIndex(
            (item) => item.fromPity
          );
          const boundaryPurple = firstPityIndex > 0 ? sequence.seq[firstPityIndex - 1] : null;
          const boundaryWash = boundaryPurple && Number(boundaryPurple.wash) < Number(sequence.seq[firstPityIndex].wash) ? Number(boundaryPurple.wash) : 0;
          const explicitKeepIds = Array.from(new Set(
            (o.initialHeldIds || []).map(Number).concat(
              (o.intervalPreserveIds || []).map(Number)
            )
          ));
          const keepChoices = [
            explicitKeepIds,
            targetIds.concat(explicitKeepIds)
          ];
          const entries = [];
          const entryKeys = /* @__PURE__ */ new Set();
          for (const keepIds of keepChoices) {
            const entry = buildBoundaryEntry(
              context,
              rawForZi,
              zizhi,
              boundaryWash,
              keepIds
            );
            const key = [
              Number(entry.state.bornSeed) || 0,
              Number(entry.state.luckSeed) || 0,
              Number(entry.state.bornRC) || 0,
              Number(entry.state.talLucky) || 0,
              (entry.state.talents || []).map(Number).join(","),
              entry.wash,
              entry.pills
            ].join("|");
            if (entryKeys.has(key)) continue;
            entryKeys.add(key);
            entries.push(entry);
          }
          let seedCount = 0;
          for (const entry of entries) {
            const preserveIds = Array.isArray(o.intervalPreserveIds) && o.intervalPreserveIds.length ? o.intervalPreserveIds.map(Number) : targetIds.filter(
              (id) => entry.state.talents.includes(id)
            );
            const requiredKeepIds = Array.isArray(
              o.intervalRequiredKeepIds
            ) && o.intervalRequiredKeepIds.length ? o.intervalRequiredKeepIds.map(Number) : [];
            const interval = IntervalSeeder.enumeratePityIntervalSeeds(
              rawForZi,
              entry,
              Object.assign({}, o, {
                context,
                preserveIds,
                requiredKeepIds,
                conflictIds: Array.isArray(o.intervalConflictIds) ? o.intervalConflictIds.map(Number) : [],
                maxStates: Number(o.maxStates) || 5e5,
                maxWashes: Number(o.maxWashes) || 6e3,
                maxJump: Number(o.maxJump) || 600,
                useTape: true,
                allowLongLock: true,
                chainLimit: Number(o.chainLimit) || 15
              })
            );
            complete = complete && interval.complete !== false;
            for (const seed of interval.seeds) {
              seedCount += 1;
              seed.boundaryWash = Number(entry.wash) || 0;
              seed.preludeKeepIds = (entry.keepIds || []).slice();
              const key = [
                zizhi,
                Number(seed.seed),
                Number(seed.firstPityId),
                Number(seed.preludeWashes),
                seed.landingKey || ""
              ].join("|");
              const previous = merged.get(key);
              if (!previous || Number(seed.preludePills) < Number(previous.preludePills)) {
                merged.set(key, seed);
              }
            }
          }
          byZizhi.push({
            zizhi,
            slots: sequence.slots,
            boundaryWash,
            firstPurple: {
              id: Number(first.id),
              wash: Number(first.wash),
              fromPity: !!first.fromPity
            },
            entries: entries.length,
            seeds: seedCount
          });
        }
        const seeds = Array.from(merged.values());
        return {
          ok: seeds.length > 0,
          seeds,
          chains: [],
          truncated: !complete,
          complete,
          metrics: {
            searchMode: "pity-interval-seeder",
            elapsedMs: Date.now() - startedAt,
            distinctSeeds: seeds.length,
            byZizhi
          }
        };
      }
      function expandTargetPinBranches(targetEvents, targetOrder, targetIds) {
        const required = new Set((targetIds || []).map(Number));
        const order = Array.from(new Set(
          (targetOrder || []).map(Number)
        ));
        const firstWash = /* @__PURE__ */ new Map();
        for (const event of targetEvents || []) {
          const id = Number(event.id);
          if (!required.has(id)) continue;
          if (!firstWash.has(id) || Number(event.wash) < firstWash.get(id)) {
            firstWash.set(id, Number(event.wash));
          }
        }
        const actual = Array.from(firstWash.keys()).sort((a, b) => {
          const ai = order.indexOf(a);
          const bi = order.indexOf(b);
          return (ai < 0 ? order.length : ai) - (bi < 0 ? order.length : bi) || firstWash.get(a) - firstWash.get(b) || a - b;
        });
        const branches = [];
        const limit = 1 << actual.length;
        for (let mask = 0; mask < limit; mask++) {
          const kept = actual.filter(
            (_, index) => (mask & 1 << index) !== 0
          );
          branches.push({
            keptTargetIds: kept,
            terminal: required.size > 0 && Array.from(required).every((id) => kept.includes(id))
          });
        }
        return branches;
      }
      function createScheduleRunShell(context, raw, zizhi, options) {
        const o = options || {};
        const engine = o.engine || J.engineFor(context, raw, zizhi);
        const targetIds = new Set((o.targetIds || []).map(Number));
        const pinIds = Array.from(new Set(
          (o.pinIds || []).map(Number)
        )).filter((id) => targetIds.has(id));
        return {
          context,
          raw,
          engine,
          zizhi,
          targetIds,
          pinIds,
          maxWashes: Math.max(1, Number(o.maxWashes) || 6e3),
          pillLimit: Number(o.maxPills) > 0 ? Number(o.maxPills) : Infinity,
          pillLimitReached: false,
          state: null,
          wash: 0,
          pills: 0,
          naturalPurples: [],
          targetEvents: [],
          seenPinIds: /* @__PURE__ */ new Set(),
          lostPinIds: /* @__PURE__ */ new Set(),
          pityPurpleId: null
        };
      }
      function createScheduleRun(context, raw, zizhi, options) {
        const run = createScheduleRunShell(
          context,
          raw,
          zizhi,
          options
        );
        run.state = run.engine.initialState(
          Object.assign({}, raw, { zizhi })
        );
        return run;
      }
      function createScheduleRunFromSnapshot(context, raw, node, options, start) {
        const snapshots = node.boundarySnapshots || [];
        const snapshot = snapshots.find((item) => Number(item.wash) === Number(start) - 1);
        if (!snapshot) return null;
        const run = createScheduleRunShell(
          context,
          raw,
          node.zizhi,
          options
        );
        const targetEvents = (node.targetEvents || []).filter((event) => Number(event.wash) < Number(start)).map((event) => Object.assign({}, event));
        const naturalPurples = (node.naturalPurplesBeforePity || []).filter((event) => Number(event.wash) < Number(start)).map((event) => Object.assign({}, event));
        const seenPinIds = new Set(targetEvents.map((event) => Number(event.id)));
        const lostPinIds = new Set(run.pinIds.filter((id) => seenPinIds.has(id) && !snapshot.state.talents.includes(id)));
        return Object.assign(run, {
          state: Object.assign({}, snapshot.state, {
            talents: snapshot.state.talents.slice()
          }),
          wash: Number(snapshot.wash) || 0,
          pills: Number(snapshot.pills) || 0,
          naturalPurples,
          targetEvents,
          seenPinIds,
          lostPinIds
        });
      }
      function forkScheduleRun(run) {
        return Object.assign({}, run, {
          naturalPurples: run.naturalPurples.slice(),
          targetEvents: run.targetEvents.slice(),
          seenPinIds: new Set(run.seenPinIds),
          lostPinIds: new Set(run.lostPinIds)
        });
      }
      function stepScheduleRun(run, byWash) {
        if (run.wash >= run.maxWashes) return false;
        run.wash += 1;
        const action = byWash.get(run.wash);
        const keepIds = run.pinIds.filter(
          (id) => run.state.talents.includes(id)
        );
        if (action) {
          let position = -1;
          if (action.id != null) {
            position = run.state.talents.indexOf(Number(action.id));
          }
          if (position < 0 && action.position != null) {
            position = Number(action.position);
          }
          if (position >= 0 && position < run.state.talents.length) {
            keepIds.push(Number(run.state.talents[position]));
          }
        }
        const keep = Array.from(new Set(keepIds)).map((id) => run.state.talents.indexOf(id)).filter((position) => position >= 0).sort((a, b) => a - b);
        const result = run.engine.wash(run.state, keep);
        run.state = result.state;
        run.pills += Number(result.cost) || 0;
        if (run.pills > run.pillLimit) {
          run.pillLimitReached = true;
          return false;
        }
        for (const event of result.generatedEvents || []) {
          if (!event.fromPity && run.engine.quality(Number(event.id)) === 4) {
            run.naturalPurples.push({
              wash: run.wash,
              id: Number(event.id)
            });
            if (run.targetIds.has(Number(event.id))) {
              run.targetEvents.push({
                wash: run.wash,
                id: Number(event.id)
              });
            }
          }
        }
        for (const id of run.pinIds) {
          if (run.state.talents.includes(id)) {
            run.seenPinIds.add(id);
          } else if (run.seenPinIds.has(id)) {
            run.lostPinIds.add(id);
          }
        }
        if (result.pityPurpleId != null) {
          run.pityPurpleId = Number(result.pityPurpleId);
          return true;
        }
        return false;
      }
      function advanceScheduleTo(run, byWash, stopWash) {
        while (run.wash < stopWash) {
          if (stepScheduleRun(run, byWash)) return false;
          if (run.pillLimitReached) return false;
        }
        return true;
      }
      function scheduleResult(run, actions) {
        return {
          zizhi: run.zizhi,
          seed: Number(run.state.luckSeed),
          firstPityId: run.pityPurpleId,
          washes: run.wash,
          pills: run.pills,
          naturalPurplesBeforePity: run.naturalPurples,
          targetEvents: run.targetEvents,
          pinIds: run.pinIds.slice(),
          keptTargetIds: run.pinIds.filter(
            (id) => run.seenPinIds.has(id) && !run.lostPinIds.has(id)
          ),
          lostPinIds: Array.from(run.lostPinIds),
          checkpointRaw: J.checkpointRaw(run.raw, run.state),
          engine: run.engine,
          state: run.state,
          exchangeReady: !!exchangeReadyMove(
            run.context,
            run.raw,
            run.state,
            run.targetIds,
            run.engine
          ),
          actions: actions.map((item) => Object.assign({}, item))
        };
      }
      function finishScheduleRun(run, byWash, actions) {
        while (run.wash < run.maxWashes) {
          const pity = stepScheduleRun(run, byWash);
          if (run.pillLimitReached) return null;
          if (pity) {
            return scheduleResult(run, actions);
          }
        }
        return null;
      }
      function runSchedule(context, raw, zizhi, actions, options) {
        const run = createScheduleRun(
          context,
          raw,
          zizhi,
          options
        );
        const byWash = /* @__PURE__ */ new Map();
        for (const action of actions || []) {
          byWash.set(Number(action.wash), action);
        }
        return finishScheduleRun(run, byWash, actions);
      }
      function materializePityRoot(context, raw, candidate, targets, options) {
        const o = options || {};
        const zizhi = Number(candidate.zizhi) || Number(raw.zizhi) || 153;
        const engine = J.engineFor(context, raw, zizhi);
        let state = engine.initialState(
          Object.assign({}, raw, { zizhi })
        );
        const actions = /* @__PURE__ */ new Map();
        for (const action of candidate.actions || []) {
          actions.set(Number(action.wash), action);
        }
        const pins = Array.from(new Set(
          (candidate.keptTargetIds || []).map(Number)
        )).filter((id) => (targets || []).map(Number).includes(id));
        const boundaryWash = Math.max(
          0,
          Number(candidate.boundaryWash) || 0
        );
        const preludeKeepIds = Array.from(new Set(
          (candidate.preludeKeepIds || []).map(Number)
        ));
        const steps = [];
        let pills = 0;
        const washLimit = Math.max(
          1,
          Number(candidate.preludeWashes) || Number(candidate.washes) || Number(o.maxWash) || 6e3
        );
        for (let wash = 1; wash <= washLimit; wash++) {
          const action = actions.get(wash);
          let keepIds = pins.filter(
            (id) => state.talents.includes(id)
          );
          if (wash <= boundaryWash) {
            keepIds = keepIds.concat(preludeKeepIds.filter(
              (id) => state.talents.includes(id)
            ));
          }
          if (action) {
            let position = action.id == null ? -1 : state.talents.indexOf(Number(action.id));
            if (position < 0 && action.position != null) {
              position = Number(action.position);
            }
            if (position >= 0 && position < state.talents.length) {
              keepIds.push(Number(state.talents[position]));
            }
            for (const value of action.positions || []) {
              const index = Number(value);
              if (index >= 0 && index < state.talents.length) {
                keepIds.push(Number(state.talents[index]));
              }
            }
            for (const id of action.lockIds || []) {
              keepIds.push(Number(id));
            }
          }
          const lockIds2 = Array.from(new Set(keepIds));
          const positions = lockIds2.map((id) => state.talents.indexOf(id)).filter((position) => position >= 0).sort((a, b) => a - b);
          steps.push({ op: "locks", lockIds: lockIds2 });
          const result = engine.wash(state, positions);
          state = result.state;
          const cost = Number(result.cost) || 0;
          pills += cost;
          steps.push({
            op: "wash",
            keepIds: lockIds2,
            count: 1,
            cost
          });
        }
        const seed = Number(state.luckSeed);
        if (seed !== Number(candidate.seed)) {
          throw new Error(
            `\u4FDD\u5E95\u6839\u79CD\u5B50\u4E0D\u4E00\u81F4: ${seed} != ${candidate.seed}`
          );
        }
        if (!candidate.prefixMinimized && Number.isFinite(Number(candidate.pills)) && pills !== Number(candidate.pills)) {
          throw new Error(
            `\u4FDD\u5E95\u6839\u4E39\u8017\u4E0D\u4E00\u81F4: ${pills} != ${candidate.pills}`
          );
        }
        const lockIds = Array.from(new Set(
          (targets || []).map(Number).filter((id) => state.talents.includes(id))
        ));
        if (lockIds.length) {
          steps.push({ op: "locks", lockIds });
        }
        return {
          zizhi,
          seed,
          pills,
          washes: washLimit,
          lockIds,
          keptTargetIds: pins.slice(),
          state,
          steps
        };
      }
      function exchangeReadyMove(context, raw, state, targets, engineOverride) {
        const engine = engineOverride || J.engineFor(context, raw, Number(state.zizhi));
        const field = (state.talents || []).map(Number);
        const targetIds = targets instanceof Set ? targets : new Set((targets || []).map(Number));
        for (let carrierPosition = field.length - 1; carrierPosition >= 0; carrierPosition--) {
          const carrierId = Number(field[carrierPosition]);
          if (targetIds.has(carrierId) || engine.quality(carrierId) !== 4 || engine.isShenmai(carrierId)) {
            continue;
          }
          const type = engine.talentType(carrierId);
          for (let index = carrierPosition - 1; index >= 0; index--) {
            const conflictId = Number(field[index]);
            if (conflictId === 251 || engine.quality(conflictId) >= 4) {
              continue;
            }
            if (engine.talentType(conflictId) !== type) continue;
            if (engine.replaceablePositions(state, [conflictId]).includes(carrierPosition)) {
              return {
                carrierId,
                conflictId,
                carrierPosition
              };
            }
            break;
          }
        }
        return null;
      }
      function advanceExchangeReadyRoot(context, raw, candidate, targets, options) {
        const root = materializePityRoot(
          context,
          raw,
          candidate,
          targets,
          options
        );
        const targetIds = new Set((targets || []).map(Number));
        const move = exchangeReadyMove(
          context,
          raw,
          root.state,
          targetIds
        );
        if (!move) return null;
        const engine = J.engineFor(context, raw, Number(root.state.zizhi));
        const orderLocks = (state2, lockIds2) => {
          const keep = lockIds2.filter(
            (id) => state2.talents.includes(Number(id))
          );
          const set = new Set(keep);
          return Object.assign({}, state2, {
            talents: keep.concat(
              state2.talents.filter((id) => !set.has(Number(id)))
            )
          });
        };
        const nextAllowed = (state2) => {
          let luck = Number(state2.luckSeed);
          for (let index = 0; index < 64; index++) {
            const [id, next] = engine.draw(luck, true);
            luck = Number(next);
            if (engine.allowed.has(Number(id)) && !state2.talents.includes(Number(id))) {
              return Number(id);
            }
          }
          return 0;
        };
        const findSupport = (state2, wantedId) => {
          const type = engine.talentType(Number(wantedId));
          return Number((state2.talents || []).find(
            (id) => id !== 251 && engine.quality(id) < 4 && engine.talentType(Number(id)) === type
          )) || 0;
        };
        let state = root.state;
        const lockIds = [move.conflictId, move.carrierId];
        state = orderLocks(state, lockIds);
        const firstTrial = engine.replace(
          state,
          state.talents.indexOf(move.carrierId),
          lockIds
        );
        const nextCarrierId = Number(firstTrial.addedId);
        const secondId = nextAllowed(firstTrial.state);
        if (!nextCarrierId || targetIds.has(nextCarrierId) || !secondId || targetIds.has(secondId) || engine.isShenmai(secondId)) {
          return null;
        }
        const steps = [];
        let pills = root.pills;
        let washes = root.washes;
        if (!findSupport(state, nextCarrierId)) {
          steps.push({ op: "locks", lockIds });
          let count = 0;
          let cost = 0;
          while (count < 160 && !findSupport(state, nextCarrierId)) {
            const positions = lockIds.map((id) => state.talents.indexOf(Number(id))).filter((position) => position >= 0);
            const washed = engine.wash(state, positions);
            state = orderLocks(washed.state, lockIds);
            count += 1;
            cost += Number(washed.cost) || 0;
          }
          const supportId2 = findSupport(state, nextCarrierId);
          if (!supportId2) return null;
          steps.push({
            op: "wash",
            keepIds: lockIds,
            count,
            cost
          });
          pills += cost;
          washes += count;
        }
        const firstLocked = orderLocks(state, lockIds);
        const first = engine.replace(
          firstLocked,
          firstLocked.talents.indexOf(move.carrierId),
          lockIds
        );
        if (Number(first.addedId) === 0) return null;
        state = first.state;
        steps.push({
          op: "exchange",
          carrierId: move.carrierId,
          lockIds,
          removedId: Number(first.removedId),
          addedId: Number(first.addedId)
        });
        const supportId = findSupport(state, nextCarrierId);
        if (!supportId) return null;
        const secondLocks = [move.conflictId, supportId].filter((id) => state.talents.includes(Number(id)));
        const secondLocked = orderLocks(state, secondLocks);
        const second = engine.replace(
          secondLocked,
          secondLocked.talents.indexOf(Number(first.addedId)),
          secondLocks
        );
        if (Number(second.addedId) !== secondId) return null;
        state = second.state;
        steps.push({
          op: "exchange",
          carrierId: Number(first.addedId),
          lockIds: secondLocks,
          removedId: Number(second.removedId),
          addedId: Number(second.addedId)
        });
        const remainingLocks = Array.from(new Set(
          lockIds.concat(secondLocks).filter((id) => state.talents.includes(Number(id)))
        ));
        steps.push({ op: "locks", lockIds: remainingLocks });
        return Object.assign({}, root, {
          source: "pity-chain-advance",
          state,
          checkpointRaw: J.checkpointRaw(raw, state),
          lockIds: remainingLocks,
          steps: root.steps.concat(steps),
          pills,
          washes,
          exchanges: Number(root.exchanges || 0) + 2,
          firstExchange: {
            carrierId: move.carrierId,
            conflictId: move.conflictId,
            removedId: Number(first.removedId),
            addedId: Number(first.addedId)
          }
        });
      }
      function addCandidate(map, candidate, actions) {
        const keptTargetIds = Array.from(new Set(
          (candidate.keptTargetIds || []).map(Number)
        )).sort((a, b) => a - b);
        const checkpoint = candidate.checkpointRaw || {};
        const checkpointKey = [
          Number(checkpoint.seed) || 0,
          Number(checkpoint.luck_seed) || 0,
          checkpoint.luck_seed_inited ? 1 : 0,
          Number(checkpoint.born_talent_rc) || 0,
          Number(checkpoint.tal_lucky) || 0,
          (checkpoint.talents || []).map((item) => Number(item && item.id != null ? item.id : item)).join(",")
        ].join("|");
        const key = `${candidate.zizhi}:${candidate.seed}:${keptTargetIds.join(",")}:` + (candidate.exchangeReady ? checkpointKey : "");
        const previous = map.get(key);
        const pills = Number(candidate.preludePills != null ? candidate.preludePills : candidate.pills) || 0;
        const washes = Number(candidate.preludeWashes != null ? candidate.preludeWashes : candidate.washes) || 0;
        if (!previous || pills < previous.pills || pills === previous.pills && washes < previous.washes) {
          map.set(key, Object.assign({}, candidate, {
            pills,
            washes,
            keptTargetIds,
            ignoredTargetIds: Array.from(new Set(
              (candidate.ignoredTargetIds || []).map(Number)
            )).sort((a, b) => a - b),
            targetEvents: (candidate.targetEvents || []).map(
              (event) => Object.assign({}, event)
            ),
            targetOrder: (candidate.targetOrder || []).map(Number),
            naturalPurplesBeforePity: candidate.naturalPurplesBeforePity || [],
            actions: actions.map((item) => Object.assign({}, item))
          }));
        }
        return {
          key,
          isNew: !previous
        };
      }
      function seedMergeKey(seed) {
        const checkpoint = seed.checkpointRaw || {};
        return [
          Number(seed.zizhi) || 0,
          Number(seed.seed) || 0,
          (seed.keptTargetIds || []).map(Number).sort(
            (a, b) => a - b
          ).join(","),
          Number(checkpoint.seed) || 0,
          Number(checkpoint.luck_seed) || 0,
          checkpoint.luck_seed_inited ? 1 : 0,
          Number(checkpoint.born_talent_rc) || 0,
          Number(checkpoint.tal_lucky) || 0,
          (checkpoint.talents || []).map(
            (item) => Number(item && item.id != null ? item.id : item)
          ).join(",")
        ].join("|");
      }
      function mergeCoverageFirst(boundarySeeds, legacySeeds) {
        const merged = /* @__PURE__ */ new Map();
        const stats = {
          boundarySeeds: boundarySeeds.length,
          legacySeeds: legacySeeds.length,
          duplicates: 0,
          boundaryPreferred: 0,
          legacyPreferred: 0
        };
        const add = (seed) => {
          const key = seedMergeKey(seed);
          const previous = merged.get(key);
          if (!previous) {
            merged.set(key, seed);
            return;
          }
          stats.duplicates += 1;
          const pills = Number(seed.preludePills != null ? seed.preludePills : seed.pills) || 0;
          const prevPills = Number(previous.preludePills != null ? previous.preludePills : previous.pills) || 0;
          const washes = Number(seed.preludeWashes != null ? seed.preludeWashes : seed.washes) || 0;
          const prevWashes = Number(previous.preludeWashes != null ? previous.preludeWashes : previous.washes) || 0;
          if (pills < prevPills || pills === prevPills && washes < prevWashes) {
            merged.set(key, seed);
            if (seed.seedSource === "boundary-landing") {
              stats.boundaryPreferred += 1;
            } else {
              stats.legacyPreferred += 1;
            }
          } else if (previous.seedSource === "boundary-landing") {
            stats.boundaryPreferred += 1;
          } else {
            stats.legacyPreferred += 1;
          }
        };
        legacySeeds.forEach(add);
        boundarySeeds.forEach(add);
        return {
          seeds: Array.from(merged.values()),
          stats
        };
      }
      function discoverPitySeedFrontier(raw, options) {
        const o = options || {};
        if (!raw || raw.luck_seed_inited) {
          throw new Error("\u79CD\u5B50\u524D\u6CBF\u8981\u6C42 luck_seed_inited=false");
        }
        const context = o.context || loadAWash();
        if (o.intervalSeeder === true) {
          let intervalError = null;
          try {
            const interval = discoverIntervalPitySeeds(
              raw,
              Object.assign({}, o, { context })
            );
            if (interval.ok && interval.seeds.length) {
              return interval;
            }
          } catch (error) {
            intervalError = String(error && error.message || error);
          }
          const fallback = discoverPitySeedFrontier(
            raw,
            Object.assign({}, o, {
              context,
              intervalSeeder: false,
              boundaryLanding: true,
              maxStates: Number(o.legacyMaxStates) || 200,
              maxRounds: Number(o.legacyMaxRounds) || 1
            })
          );
          fallback.metrics = Object.assign({}, fallback.metrics, {
            intervalFallback: true,
            intervalError
          });
          return fallback;
        }
        if (o.boundaryLanding === true) {
          const boundary = BoundaryFrontier.discoverBoundaryLandings(
            raw,
            Object.assign({}, o, { context })
          );
          const boundarySeeds = boundary.results.map(
            (item) => Object.assign({}, item, {
              seedSource: "boundary-landing",
              firstPityId: item.pityId,
              preludeWashes: item.washes,
              preludePills: item.pills,
              checkpointRaw: J.checkpointRaw(raw, item.state),
              jumpsTo: [Number(item.dropCount) || 0],
              actualJumps: Number(item.dropCount) || 0,
              keptTargetIds: [],
              ignoredTargetIds: [],
              targetEvents: [],
              targetOrder: (o.targetOrder || o.targetIds || []).map(Number)
            })
          );
          for (const item of boundary.landingSeeds || []) {
            boundarySeeds.push({
              zizhi: Number(item.zizhi),
              seed: Number(item.seed),
              firstPityId: Number(item.pityId),
              pityId: Number(item.pityId),
              preludePills: Number(item.pills) || 0,
              preludeWashes: Number(item.wash) || 0,
              pills: Number(item.pills) || 0,
              washes: Number(item.wash) || 0,
              checkpointRaw: item.checkpointRaw,
              actions: (item.actions || []).map(
                (action) => Object.assign({}, action)
              ),
              keptTargetIds: [],
              ignoredTargetIds: [],
              targetEvents: [],
              targetOrder: (o.targetOrder || o.targetIds || []).map(Number),
              seedSource: "landing-search",
              landingSearchExpanded: Number(item.expanded) || 0,
              landingSearchLocks: Number(item.usedLocks) || 0
            });
          }
          const legacy = discoverPitySeedFrontier(
            raw,
            Object.assign({}, o, {
              context,
              boundaryLanding: false
            })
          );
          const legacySeeds = (legacy.seeds || []).map(
            (seed) => Object.assign({}, seed, {
              seedSource: seed.seedSource || "legacy-pity"
            })
          );
          const merged = mergeCoverageFirst(
            boundarySeeds,
            legacySeeds
          );
          return {
            ok: boundary.ok || legacy.ok,
            seeds: merged.seeds,
            chains: boundary.chains,
            truncated: boundary.truncated,
            metrics: Object.assign({}, boundary.metrics, {
              searchMode: "hybrid-boundary-landing",
              distinctSeeds: merged.seeds.length,
              cacheHit: false,
              merge: merged.stats,
              legacyMetrics: legacy.metrics
            })
          };
        }
        const sessionCache = o.cache && typeof o.cache.get === "function" && typeof o.cache.set === "function" ? o.cache : null;
        const cacheKey = sessionCache ? frontierCacheKey(raw, o) : "";
        if (sessionCache && sessionCache.has(cacheKey)) {
          const cached = sessionCache.get(cacheKey);
          return Object.assign({}, cached, {
            metrics: Object.assign(
              {},
              cached.metrics || {},
              { cacheHit: true, cacheKey }
            )
          });
        }
        const zizhiList = Array.isArray(o.zizhiList) ? o.zizhiList.map(Number) : [153, 154];
        const maxRounds = Math.max(1, Number(o.maxRounds) || 4);
        const boundarySpan = Math.max(
          1,
          Number(o.boundarySpan) || 16
        );
        const maxSeeds = Number(o.maxSeeds) > 0 ? Number(o.maxSeeds) : 500;
        const upperBoundPills = Number(o.upperBoundPills) > 0 ? Number(o.upperBoundPills) : Infinity;
        const runOptions = Object.assign({}, o, {
          maxPills: upperBoundPills
        });
        const targetOrder = Array.from(new Set(
          (o.targetOrder || o.targetIds || []).map(Number)
        ));
        const targetIds = Array.from(new Set(
          (o.targetIds || []).map(Number)
        ));
        const candidates = /* @__PURE__ */ new Map();
        const metrics = {
          exploredSchedules: 0,
          snapshotPrefixHits: 0,
          mutationSnapshotHits: 0,
          postMutationStateHits: 0,
          prefixReplayBuilds: 0,
          newSeedsByRound: [],
          targetBranches: 0,
          preludePruned: 0,
          truncated: false
        };
        const postMutationCache = /* @__PURE__ */ new Map();
        const postMutationKey = (run, pinIds, actions, fromWash) => [
          Number(run.zizhi) || 0,
          (pinIds || []).map(Number).sort((a, b) => a - b).join(","),
          Number(run.state && run.state.bornSeed) || 0,
          Number(run.state && run.state.luckSeed) || 0,
          Number(run.state && run.state.bornRC) || 0,
          Number(run.state && run.state.talLucky) || 0,
          (run.state && run.state.talents || []).map(Number).join(","),
          (run.naturalPurples || []).map((event) => `${Number(event.wash)}:${Number(event.id)}`).join(","),
          (run.targetEvents || []).map((event) => `${Number(event.wash)}:${Number(event.id)}`).join(","),
          Array.from(run.lostPinIds || []).map(Number).sort((a, b) => a - b).join(","),
          (actions || []).filter((action) => Number(action.wash) > Number(fromWash)).map((action) => `${Number(action.wash)}:${Number(action.position)}`).join(";")
        ].join("|");
        const addScheduleBranches = (base, actions) => {
          const events = (base.targetEvents || base.naturalPurplesBeforePity || []).filter((event) => targetIds.includes(Number(event.id)));
          const branches = targetIds.length ? expandTargetPinBranches(events, targetOrder, targetIds) : [{ keptTargetIds: [], terminal: false }];
          const keys = [];
          for (const branch of branches) {
            if (candidates.size >= maxSeeds) {
              metrics.truncated = true;
              break;
            }
            let candidate = base;
            if (branch.keptTargetIds.length) {
              candidate = runSchedule(
                context,
                raw,
                base.zizhi,
                actions,
                Object.assign({}, runOptions, {
                  targetIds,
                  pinIds: branch.keptTargetIds
                })
              );
              if (!candidate) continue;
              if (!branch.keptTargetIds.every(
                (id) => candidate.keptTargetIds.includes(id)
              )) {
                continue;
              }
            }
            const keptTargetIds = Array.from(new Set(
              (candidate.keptTargetIds || []).map(Number)
            ));
            const seenTargetIds = Array.from(new Set(
              (candidate.targetEvents || events).map((event) => Number(event.id))
            ));
            const fieldIds = new Set(
              ((candidate.checkpointRaw || {}).talents || []).map((item) => Number(item && item.id != null ? item.id : item))
            );
            candidate = Object.assign({}, candidate, {
              targetIds: targetIds.slice(),
              targetOrder: targetOrder.slice(),
              keptTargetIds,
              exchangeReady: candidate.state ? !!exchangeReadyMove(
                context,
                raw,
                candidate.state,
                targetIds,
                candidate.engine
              ) : !!candidate.exchangeReady,
              ignoredTargetIds: seenTargetIds.filter(
                (id) => !keptTargetIds.includes(id)
              ),
              targetEvents: (candidate.targetEvents || events).map((event) => Object.assign({}, event)),
              terminal: targetIds.length > 0 && targetIds.every((id) => fieldIds.has(id))
            });
            const branchPills = Number(candidate.preludePills != null ? candidate.preludePills : candidate.pills) || 0;
            const branchWashes = Number(candidate.preludeWashes != null ? candidate.preludeWashes : candidate.washes) || 0;
            if (branchPills > upperBoundPills) {
              metrics.preludePruned += 1;
              continue;
            }
            candidate.branchKey = `keep:${keptTargetIds.slice().sort((a, b) => a - b).join(",")}:${candidate.terminal ? "terminal" : "search"}:${branchPills}/${branchWashes}`;
            const added = addCandidate(candidates, candidate, actions);
            metrics.targetBranches += 1;
            keys.push({
              key: added.key,
              isNew: added.isNew,
              terminal: !!(candidates.get(added.key) || {}).terminal
            });
          }
          return keys;
        };
        const seedRoots = [];
        const engines = /* @__PURE__ */ new Map();
        for (const zizhi of zizhiList) {
          const enumerated = J.enumerateJumpSeeds(
            raw,
            Object.assign(
              { allowLongLock: o.allowLongLock === true },
              o,
              { context, zizhi }
            )
          );
          for (const seed of enumerated.seeds) {
            const added = addScheduleBranches(
              seed,
              seed.actions || seed.jumpsUsed || []
            );
            for (const item of added) {
              if (!item.terminal) {
                seedRoots.push(candidates.get(item.key));
              }
            }
          }
        }
        let frontier = seedRoots.slice();
        for (let round = 0; round < maxRounds && frontier.length && candidates.size < maxSeeds; round++) {
          const before = candidates.size;
          const next = [];
          for (const node of frontier) {
            const slots = Number(
              context.ZZ_DATA[String(node.zizhi)].num_talent
            );
            const usedWashes = new Set(
              node.actions.map((action) => Number(action.wash))
            );
            const start = Math.max(
              1,
              node.washes - boundarySpan
            );
            const baseActions = /* @__PURE__ */ new Map();
            for (const action of node.actions) {
              baseActions.set(Number(action.wash), action);
            }
            const runOptionsForNode = Object.assign({}, runOptions, {
              targetIds,
              pinIds: node.keptTargetIds || [],
              engine: engines.has(node.zizhi) ? engines.get(node.zizhi) : (() => {
                const engine = J.engineFor(
                  context,
                  raw,
                  node.zizhi
                );
                engines.set(node.zizhi, engine);
                return engine;
              })()
            });
            const snapshotRun = createScheduleRunFromSnapshot(
              context,
              raw,
              node,
              runOptionsForNode,
              start
            );
            const baseRun = snapshotRun || createScheduleRun(
              context,
              raw,
              node.zizhi,
              runOptionsForNode
            );
            if (snapshotRun) metrics.snapshotPrefixHits += 1;
            else metrics.prefixReplayBuilds += 1;
            if (!advanceScheduleTo(baseRun, baseActions, start - 1)) {
              continue;
            }
            for (let wash = start; wash <= node.washes; wash++) {
              if (!usedWashes.has(wash)) {
                const runAtWash = createScheduleRunFromSnapshot(
                  context,
                  raw,
                  node,
                  runOptionsForNode,
                  wash
                );
                if (runAtWash) metrics.mutationSnapshotHits += 1;
                for (let position = 0; position < slots; position++) {
                  if (candidates.size >= maxSeeds) {
                    metrics.truncated = true;
                    break;
                  }
                  const mutation = {
                    wash,
                    position,
                    source: "boundary-mutation"
                  };
                  const actions = node.actions.concat([mutation]);
                  const branchActions = new Map(baseActions);
                  branchActions.set(wash, mutation);
                  const mutationRun = forkScheduleRun(
                    runAtWash || baseRun
                  );
                  const mutationPity = stepScheduleRun(
                    mutationRun,
                    branchActions
                  );
                  let found = mutationPity ? scheduleResult(mutationRun, actions) : null;
                  if (!mutationPity && !mutationRun.pillLimitReached) {
                    const stateKey = postMutationKey(
                      mutationRun,
                      node.keptTargetIds || [],
                      actions,
                      wash
                    );
                    if (postMutationCache.has(stateKey)) {
                      found = postMutationCache.get(stateKey);
                      metrics.postMutationStateHits += 1;
                    } else {
                      found = finishScheduleRun(
                        mutationRun,
                        branchActions,
                        actions
                      );
                      postMutationCache.set(stateKey, found);
                    }
                  }
                  metrics.exploredSchedules += 1;
                  if (!found) continue;
                  const added = addScheduleBranches(
                    found,
                    actions
                  );
                  for (const item of added) {
                    if (item.terminal) continue;
                    if (item.isNew) {
                      next.push(candidates.get(item.key));
                    }
                  }
                }
              }
              if (candidates.size >= maxSeeds) break;
              if (stepScheduleRun(baseRun, baseActions)) break;
              if (baseRun.pillLimitReached) break;
            }
            if (candidates.size >= maxSeeds) break;
          }
          metrics.newSeedsByRound.push(candidates.size - before);
          frontier = next;
        }
        const result = {
          ok: true,
          seeds: Array.from(candidates.values()),
          metrics: Object.assign({}, metrics, {
            distinctSeeds: candidates.size,
            naturalPurpleSeeds: Array.from(candidates.values()).filter(
              (item) => item.naturalPurplesBeforePity.length > 0
            ).length,
            cacheHit: false,
            cacheKey
          })
        };
        if (sessionCache) {
          sessionCache.set(cacheKey, result);
        }
        return result;
      }
      function discoverPitySeedFrontierAsync(raw, options) {
        const o = options || {};
        const zizhiList = Array.isArray(o.zizhiList) ? o.zizhiList.map(Number) : [153, 154];
        const workerOptions = Object.assign({}, o);
        delete workerOptions.context;
        delete workerOptions.cache;
        const tasks = zizhiList.map((zizhi) => new Promise((resolve, reject) => {
          const worker = new Worker(FRONTIER_WORKER, {
            workerData: {
              raw,
              options: workerOptions,
              zizhi
            }
          });
          let settled = false;
          const finish = (callback) => (value) => {
            if (settled) return;
            settled = true;
            callback(value);
            worker.terminate().catch(() => {
            });
          };
          worker.once("message", (message) => {
            if (!message || !message.ok) {
              finish(reject)(new Error(
                message && message.error || "pity frontier worker failed"
              ));
              return;
            }
            finish(resolve)(message.result);
          });
          worker.once("error", finish(reject));
        }));
        return Promise.all(tasks).then((results) => {
          const seeds = results.flatMap((result) => result.seeds || []);
          const merged = mergeCoverageFirst([], seeds);
          return {
            ok: results.some((result) => result.ok),
            seeds: merged.seeds,
            chains: results.flatMap((result) => result.chains || []),
            truncated: results.some((result) => result.truncated),
            metrics: {
              searchMode: "parallel-hybrid-boundary-landing",
              workers: results.length,
              distinctSeeds: merged.seeds.length,
              merge: merged.stats,
              byZizhi: results.map((result) => result.metrics)
            }
          };
        }).catch(() => discoverPitySeedFrontier(raw, options));
      }
      if (__require.main === module) {
        const fs = require_node_shims5();
        const path2 = require_node_shims3();
        const savePath = U.findSavePath(path2.join(
          "",
          "..",
          "output",
          "\u5B58\u6863",
          "ios-s20-\u5C06\u8FDB\u9152",
          "20261111-092203"
        ));
        const save = JSON.parse(fs.readFileSync(savePath, "utf8"));
        const selected = U.selectRole(U.collectRoles(save), "\u6B65\u60CA\u4E91");
        const meta = JSON.parse(fs.readFileSync(
          path2.join(path2.dirname(savePath), "dat.meta.json"),
          "utf8"
        ));
        const raw = U.buildRaw(save, selected.role, meta, 1);
        const result = discoverPitySeedFrontier(raw, {
          zizhiList: [153, 154],
          maxRounds: Number(process.argv[2]) || 6,
          boundarySpan: Number(process.argv[3]) || 16
        });
        console.log(JSON.stringify(result, null, 2));
      }
      module.exports = {
        discoverPitySeedFrontier,
        discoverPitySeedFrontierAsync,
        discoverIntervalPitySeeds,
        mergeCoverageFirst,
        expandTargetPinBranches,
        materializePityRoot,
        advanceExchangeReadyRoot,
        runSchedule
      };
    }
  });

  // awash-shim:/Users/cunses/Documents/ChatGPT/guanxing/awash/browser/node_shims.js?export=os
  var require_node_shims6 = __commonJS({
    "awash-shim:/Users/cunses/Documents/ChatGPT/guanxing/awash/browser/node_shims.js?export=os"(exports, module) {
      module.exports = require_node_shims().os;
    }
  });

  // awash/seed_checkpoint_quality.js
  var require_seed_checkpoint_quality = __commonJS({
    "awash/seed_checkpoint_quality.js"(exports, module) {
      "use strict";
      var os = require_node_shims6();
      var path = require_node_shims3();
      var { Worker } = require_node_shims4();
      var { loadAWash } = require_context();
      var {
        findInitialRoutes
      } = require_fixed_chain_initial_route();
      var WORKER = path.join("", "seed_checkpoint_worker.js");
      var localContext = null;
      function createCheckpointWorker() {
        return new Worker(WORKER);
      }
      function routeRank(route) {
        return [
          Number(route && route.pills) || 0,
          Number(route && route.washes) || 0,
          Number(route && route.exchanges) || 0
        ];
      }
      function routeBeats(candidate, incumbent) {
        if (!candidate) return false;
        if (!incumbent) return true;
        const left = routeRank(candidate);
        const right = routeRank(incumbent);
        for (let index = 0; index < left.length; index++) {
          if (left[index] !== right[index]) {
            return left[index] < right[index];
          }
        }
        return false;
      }
      function routeSignature(route) {
        if (!route) return "";
        return [
          route.seed,
          route.pills,
          route.washes,
          route.exchanges,
          route.finalStateKey || "",
          route.signature || JSON.stringify(route.steps || [])
        ].join("|");
      }
      function optimizeGlobalBest(rootRaw, targets, best, options, metrics) {
        const o = options || {};
        if (!best || o.optimizeBest === false || !best.checkpointRaw || !Array.isArray(best.continuationSteps) || !(Number(best.seedCheckpointPills) >= 0)) {
          return best;
        }
        if (!localContext) localContext = loadAWash();
        const checkpointPills = Number(best.seedCheckpointPills) || 0;
        const budget = Math.max(
          1,
          Number(best.pills) - checkpointPills
        );
        const startedAt = Date.now();
        let optimized;
        try {
          optimized = localContext.WashFixedChain.optimizeRoutes(
            best.checkpointRaw,
            targets,
            [{
              steps: best.continuationSteps,
              replay: {
                pills: Number(best.continuationPills) || 0,
                washes: Number(best.continuationWashes) || 0,
                exchanges: Number(best.exchanges) || 0
              }
            }],
            {
              budget,
              limits: o.limits || {},
              incumbentSearch: o.incumbentSearch,
              incumbentBeamWidth: o.incumbentBeamWidth,
              incumbentPasses: o.incumbentPasses,
              incumbentMaxNodes: o.incumbentMaxNodes,
              incumbentMaxRuntimeMs: o.incumbentMaxRuntimeMs,
              optimizerCandidates: o.optimizerCandidates
            }
          );
        } catch (error) {
          optimized = null;
        }
        metrics.optimizationSearches += 1;
        metrics.optimizationElapsedMs += Date.now() - startedAt;
        if (!optimized || !optimized.ok || !optimized.route) return best;
        const steps = (best.seedCheckpointSteps || []).concat(optimized.route.steps || []);
        let replayed;
        try {
          replayed = localContext.WashSearchV2.replay(
            rootRaw,
            targets,
            steps
          );
        } catch (error) {
          return best;
        }
        if (!replayed.ok || !routeBeats({
          pills: replayed.pills,
          washes: replayed.washes,
          exchanges: replayed.exchanges
        }, best)) {
          return best;
        }
        return Object.assign({}, best, {
          pills: replayed.pills,
          washes: replayed.washes,
          exchanges: replayed.exchanges,
          finalTalents: replayed.finalTalents,
          finalStateKey: replayed.finalStateKey,
          steps,
          status: optimized.status,
          stopReason: optimized.stopReason,
          optimized: true,
          optimizationMetrics: optimized.metrics
        });
      }
      var PersistentWorkerPool = class {
        constructor(size) {
          this.workers = [];
          this.idle = [];
          this.queue = [];
          this.pending = /* @__PURE__ */ new Map();
          this.sequence = 0;
          for (let index = 0; index < size; index++) {
            const worker = createCheckpointWorker();
            worker.on("message", (message) => {
              const pending = this.pending.get(message.id);
              if (!pending) return;
              this.pending.delete(message.id);
              pending.resolve(message.result);
              this.idle.push(worker);
              this.dispatch();
            });
            worker.on("error", (error) => {
              for (const [id, pending] of this.pending) {
                if (pending.worker !== worker) continue;
                this.pending.delete(id);
                pending.reject(error);
              }
            });
            this.workers.push(worker);
            this.idle.push(worker);
          }
        }
        run(data) {
          return new Promise((resolve, reject) => {
            this.queue.push({ data, resolve, reject });
            this.dispatch();
          });
        }
        dispatch() {
          while (this.idle.length && this.queue.length) {
            const worker = this.idle.pop();
            const task = this.queue.shift();
            const id = ++this.sequence;
            this.pending.set(id, {
              worker,
              resolve: task.resolve,
              reject: task.reject
            });
            worker.postMessage({ id, data: task.data });
          }
        }
        async close() {
          await Promise.all(this.workers.map(
            (worker) => worker.terminate()
          ));
        }
        async cancelPending() {
          const cancelled = {
            ok: false,
            status: "cancelled",
            stopReason: "another-checkpoint-found-a-route"
          };
          for (const task of this.queue.splice(0)) {
            task.resolve(cancelled);
          }
          for (const pending of this.pending.values()) {
            pending.resolve(cancelled);
          }
          this.pending.clear();
          await Promise.all(this.workers.map(
            (worker) => worker.terminate()
          ));
          this.workers = [];
          this.idle = [];
        }
      };
      function normalizeCheckpoints(checkpoints) {
        const byKey = /* @__PURE__ */ new Map();
        for (const checkpoint of checkpoints || []) {
          if (!checkpoint || !checkpoint.raw) continue;
          const source = String(checkpoint.source || "seed");
          const pins = Array.isArray(checkpoint.pinTargetIds) ? checkpoint.pinTargetIds.map(Number).sort((a, b) => a - b) : [];
          const key = [
            source,
            checkpoint.raw.luck_seed,
            checkpoint.raw.luck_seed_inited ? "1" : "0",
            Number(checkpoint.raw.seed) || 0,
            Number(checkpoint.raw.born_talent_rc) || 0,
            Number(checkpoint.raw.tal_lucky) || 0,
            (checkpoint.raw.talents || []).map((item2) => Number(item2 && item2.id != null ? item2.id : item2)).join(","),
            pins.join(",")
          ].join("|");
          const item = Object.assign({}, checkpoint, {
            source,
            chainKey: `${Number(checkpoint.raw.zizhi) || 0}:${Number(checkpoint.raw.luck_seed) || 0}`,
            pills: Math.max(0, Number(checkpoint.pills) || 0),
            washes: Math.max(0, Number(checkpoint.washes) || 0),
            exchanges: Math.max(0, Number(checkpoint.exchanges) || 0),
            steps: Array.isArray(checkpoint.steps) ? checkpoint.steps.slice() : [],
            seedChain: Array.isArray(checkpoint.seedChain) ? checkpoint.seedChain.slice() : [],
            pinTargetIds: pins,
            key
          });
          const prior = byKey.get(key);
          if (!prior || item.pills < prior.pills || item.pills === prior.pills && item.washes < prior.washes) {
            byKey.set(key, item);
          }
        }
        const groups = /* @__PURE__ */ new Map();
        for (const item of byKey.values()) {
          const groupKey = `${Number(item.raw.zizhi) || 0}:${Number(item.raw.luck_seed) || 0}`;
          if (!groups.has(groupKey)) groups.set(groupKey, []);
          groups.get(groupKey).push(item);
        }
        const scheduled = [];
        for (let index = 0; ; index++) {
          let added = false;
          for (const group of groups.values()) {
            if (index >= group.length) continue;
            scheduled.push(group[index]);
            added = true;
          }
          if (!added) break;
        }
        return scheduled;
      }
      async function runLocal(data) {
        if (!localContext) localContext = loadAWash();
        const checkpoint = data.checkpoint;
        let solved;
        if (data.screenOnly !== false) {
          const initial = await findInitialRoutes(
            checkpoint.raw,
            data.targets,
            {
              budget: data.budget,
              horizon: data.horizon,
              requiredHeldIds: checkpoint.pinTargetIds || [],
              targetOrder: data.targetOrder || data.targets,
              limits: data.limits || {},
              runtime: data.runtime || {}
            }
          );
          const route = (initial || []).filter((item) => item && Array.isArray(item.steps) && Number(item.pills) <= data.budget).sort(
            (a, b) => Number(a.pills) - Number(b.pills) || Number(a.washes) - Number(b.washes) || Number(a.exchanges) - Number(b.exchanges)
          )[0] || null;
          solved = {
            ok: !!route,
            status: route ? "initial-route-screened" : "no-route",
            stopReason: route ? "initial-route-screened" : "initial-search-no-route",
            route
          };
        } else {
          solved = await localContext.WashFixedChain.solve(
            checkpoint.raw,
            data.targets,
            {
              budget: data.budget,
              horizon: data.horizon,
              findInitialRoutes,
              requiredHeldIds: checkpoint.pinTargetIds || [],
              targetOrder: data.targetOrder || data.targets,
              limits: data.limits || {},
              runtime: data.runtime || {}
            }
          );
        }
        if (!solved.ok || !solved.route) {
          return {
            ok: false,
            source: checkpoint.source,
            status: solved.status,
            stopReason: solved.stopReason
          };
        }
        const steps = checkpoint.steps.concat(solved.route.steps || []);
        let replayed;
        try {
          replayed = localContext.WashSearchV2.replay(
            data.rootRaw,
            data.targets,
            steps
          );
        } catch (error) {
          return {
            ok: false,
            source: checkpoint.source,
            status: "materialization-rejected",
            stopReason: "checkpoint-replay-rejected"
          };
        }
        return {
          ok: replayed.ok,
          source: checkpoint.source,
          seedCheckpointSource: checkpoint.source,
          seedCheckpointPills: checkpoint.pills,
          seedCheckpointWashes: checkpoint.washes,
          seedCheckpointSteps: checkpoint.steps,
          checkpointRaw: checkpoint.raw,
          continuationSteps: solved.route.steps || [],
          continuationPills: Number(solved.route.pills) || 0,
          continuationWashes: Number(solved.route.washes) || 0,
          seedChain: checkpoint.seedChain,
          seed: Number(checkpoint.raw.luck_seed),
          zizhi: Number(checkpoint.raw.zizhi),
          pills: replayed.pills,
          washes: replayed.washes,
          exchanges: replayed.exchanges,
          finalTalents: replayed.finalTalents,
          finalStateKey: replayed.finalStateKey,
          steps,
          status: solved.status,
          stopReason: solved.stopReason
        };
      }
      if (typeof globalThis !== "undefined" && globalThis.__AWASH_BROWSER_RUNTIME__) {
        globalThis.__awashRunCheckpoint = runLocal;
      }
      async function solveSeedCheckpointQuality(rootRaw, checkpoints, targetIds, options) {
        const o = options || {};
        const startedAt = Date.now();
        const targets = (targetIds || []).map(Number);
        const ordered = normalizeCheckpoints(checkpoints);
        const inputCheckpointCount = (checkpoints || []).length;
        const cpuCount = typeof os.availableParallelism === "function" ? os.availableParallelism() : os.cpus().length;
        const concurrency = Math.max(
          1,
          Math.min(
            Number(o.concurrency) || Math.min(16, cpuCount),
            o.stopOnFirstRoute ? 2 : 16,
            ordered.length || 1
          )
        );
        const limits = Object.assign({}, o.limits || {});
        const maxRuntimeMs = Math.max(
          1,
          Number(limits.maxRuntimeMs) || 3e5
        );
        const deadline = startedAt + maxRuntimeMs;
        const firstHorizon = Number(o.horizon) || 2e3;
        const cache = o.sessionCache && typeof o.sessionCache.get === "function" && typeof o.sessionCache.set === "function" ? o.sessionCache : /* @__PURE__ */ new Map();
        const pool = ordered.length > 0 && concurrency > 0 ? new PersistentWorkerPool(concurrency) : null;
        const requestedBudget = Number(o.budget);
        let upperBound = Number.isFinite(requestedBudget) && requestedBudget > 0 ? requestedBudget : Infinity;
        let best = null;
        const stopOnFirstRoute = !!o.stopOnFirstRoute;
        const metrics = {
          inputCheckpointCount,
          checkpointCount: ordered.length,
          checkpointDeduplicated: Math.max(
            0,
            inputCheckpointCount - ordered.length
          ),
          checkpointSearches: 0,
          screenSearches: 0,
          optimizationSearches: 0,
          upperBoundPruned: 0,
          chainCount: new Set(
            ordered.map((item) => item.chainKey)
          ).size,
          maxActiveChains: 0,
          cacheHits: 0,
          concurrency,
          horizons: [],
          firstRouteMs: null,
          optimizationElapsedMs: 0,
          elapsedMs: 0
        };
        async function runCheckpoint(checkpoint, horizon) {
          if (checkpoint.pills >= upperBound) {
            metrics.upperBoundPruned += 1;
            return {
              ok: false,
              status: "resource-limited",
              stopReason: "prefix-at-or-over-upper-bound"
            };
          }
          const budget = upperBound - checkpoint.pills;
          if (!(budget > 0)) {
            return {
              ok: false,
              status: "resource-limited",
              stopReason: "no-remaining-budget"
            };
          }
          const targetOrderKey = (o.targetOrder || targets).join(",");
          const cacheKey = `${checkpoint.key}|${budget}|${horizon}|${targetOrderKey}`;
          if (cache.has(cacheKey)) {
            metrics.cacheHits++;
            return cache.get(cacheKey);
          }
          metrics.checkpointSearches++;
          metrics.screenSearches++;
          const remaining = Math.max(1, deadline - Date.now());
          const data = {
            rootRaw,
            targets,
            checkpoint,
            budget,
            horizon,
            screenOnly: o.screenOnly !== false,
            targetOrder: o.targetOrder || targets,
            limits: Object.assign({}, limits, {
              maxRuntimeMs: Math.min(
                maxRuntimeMs,
                remaining
              )
            }),
            runtime: o.runtime || {}
          };
          let result;
          if (pool) {
            result = await pool.run(data);
          } else {
            result = await runLocal(data);
          }
          if (result && result.status === "cancelled") return result;
          cache.set(cacheKey, result);
          if (result && result.ok && routeBeats(result, best)) {
            best = result;
            upperBound = Math.min(upperBound, result.pills);
            if (metrics.firstRouteMs == null) {
              metrics.firstRouteMs = Date.now() - startedAt;
            }
          }
          return result;
        }
        async function runStage(horizon) {
          let stopped = false;
          const routes = [];
          let cursor = 0;
          const activeChains = /* @__PURE__ */ new Set();
          async function workerLoop() {
            while (!stopped) {
              if (Date.now() >= deadline) {
                stopped = true;
                break;
              }
              const index = cursor++;
              if (index >= ordered.length) break;
              const checkpoint = ordered[index];
              activeChains.add(checkpoint.chainKey);
              metrics.maxActiveChains = Math.max(
                metrics.maxActiveChains,
                activeChains.size
              );
              const result = await runCheckpoint(
                checkpoint,
                horizon
              );
              routes.push(result);
              activeChains.delete(checkpoint.chainKey);
              if (stopOnFirstRoute && result && result.ok && result.route) {
                stopped = true;
                if (pool) await pool.cancelPending();
              }
            }
          }
          await Promise.all(Array.from(
            {
              length: Math.min(
                concurrency,
                ordered.length
              )
            },
            workerLoop
          ));
          return {
            horizon,
            routes,
            stopped,
            timedOut: Date.now() >= deadline
          };
        }
        try {
          const horizonStages = [firstHorizon];
          if (o.adaptiveHorizon !== false) {
            const ceiling = Math.min(
              6e3,
              Math.max(firstHorizon, Number(o.maxAdaptiveHorizon) || 6e3)
            );
            let next = firstHorizon;
            while (next < ceiling) {
              next = Math.min(ceiling, next * 2);
              horizonStages.push(next);
            }
          }
          for (const horizon of horizonStages) {
            const stage = await runStage(horizon);
            metrics.horizons.push({
              horizon,
              upperBound,
              firstRouteMs: metrics.firstRouteMs,
              signature: routeSignature(best),
              timedOut: stage.timedOut
            });
            if (best || stage.timedOut) break;
          }
        } finally {
          if (pool) await pool.close();
        }
        best = optimizeGlobalBest(
          rootRaw,
          targets,
          best,
          o,
          metrics
        );
        metrics.elapsedMs = Date.now() - startedAt;
        metrics.totalElapsedMs = metrics.elapsedMs;
        return {
          ok: !!best,
          status: best ? "resource-limited" : "no-route",
          provenOptimal: false,
          route: best,
          metrics,
          stopReason: best ? stopOnFirstRoute && metrics.firstRouteMs != null ? "first-route" : metrics.elapsedMs >= maxRuntimeMs ? "max-runtime" : "checkpoint-quality-exhausted" : "checkpoint-quality-no-route",
          strategy: "awash-seed-checkpoint-quality"
        };
      }
      module.exports = {
        solveSeedCheckpointQuality
      };
    }
  });

  // awash/seed_chain_order.js
  var require_seed_chain_order = __commonJS({
    "awash/seed_chain_order.js"(exports, module) {
      "use strict";
      function readLuckChain(context, raw, candidate, limit, cache) {
        const zizhi = Number(candidate.zizhi) || Number(raw.zizhi) || 153;
        const key = `${zizhi}:${Number(candidate.seed)}`;
        if (cache && cache.has(key)) {
          return cache.get(key).slice();
        }
        const zz = context.ZZ_DATA[String(zizhi)];
        if (!zz) return [];
        const engine = new context.WashSourceEngine.Engine(
          context.TALENT_DATA,
          candidate.checkpointRaw || raw,
          {
            slotCount: Number(zz.num_talent) || 0,
            pity: Number(zz.bd_zz) || 0,
            eat: Number(zz.eat_xisui) || 0,
            eligibleZi: zizhi,
            advancePerDraw: true
          }
        );
        let luck = Number(candidate.seed);
        const chain = [];
        for (let index = 0; index < Math.max(1, Number(limit) || 15) && Number.isFinite(luck); index++) {
          let draw;
          try {
            draw = engine.draw(luck, true);
          } catch (error) {
            break;
          }
          luck = Number(draw[1]);
          const id = Number(draw[0]);
          if (engine.allowed.has(id)) chain.push(id);
        }
        if (cache) cache.set(key, chain.slice());
        return chain;
      }
      function scoreSeedChain(context, raw, candidate, targets, options) {
        const o = options || {};
        const targetSet = new Set((targets || []).map(Number));
        const chain = readLuckChain(
          context,
          raw,
          candidate,
          o.chainLimit || 15,
          o.chainCache
        );
        const hits = (count) => new Set(
          chain.slice(0, count).filter((id) => targetSet.has(id))
        ).size;
        const firstTarget = chain.findIndex((id) => targetSet.has(id));
        return {
          candidate,
          chain,
          targetHits3: hits(Number(o.window) || 3),
          targetHits4: hits(4),
          targetHits5: hits(5),
          targetHits6: hits(6),
          targetHits7: hits(7),
          targetHits8: hits(8),
          firstTarget: firstTarget < 0 ? 999 : firstTarget + 1,
          preludePills: Number(
            candidate.preludePills != null ? candidate.preludePills : candidate.pills
          ) || 0
        };
      }
      function compareSeedChainScores(a, b) {
        return b.targetHits3 - a.targetHits3 || b.targetHits4 - a.targetHits4 || b.targetHits5 - a.targetHits5 || b.targetHits6 - a.targetHits6 || b.targetHits7 - a.targetHits7 || b.targetHits8 - a.targetHits8 || a.preludePills - b.preludePills || Number(a.candidate && a.candidate.seed) - Number(b.candidate && b.candidate.seed);
      }
      function indexPitySeedChains(context, raw, candidates, targets, options) {
        const o = options || {};
        const chainCache = o.chainCache instanceof Map ? o.chainCache : /* @__PURE__ */ new Map();
        let chainBuilds = 0;
        let chainCacheHits = 0;
        const scored = (candidates || []).map((candidate) => {
          const zizhi = Number(candidate.zizhi) || Number(raw.zizhi) || 153;
          const key = `${zizhi}:${Number(candidate.seed)}`;
          const cached = chainCache.has(key);
          if (cached) chainCacheHits += 1;
          const item = scoreSeedChain(
            context,
            raw,
            candidate,
            targets,
            Object.assign({}, o, { chainCache })
          );
          if (!cached) {
            chainCache.set(key, item.chain.slice());
            chainBuilds += 1;
          }
          return item;
        });
        return {
          candidates: scored.map((item) => Object.assign(
            {},
            item.candidate,
            {
              chain: item.chain.slice(),
              chainScore: {
                firstTarget: item.firstTarget,
                targetHits3: item.targetHits3,
                targetHits4: item.targetHits4,
                targetHits5: item.targetHits5,
                targetHits6: item.targetHits6,
                targetHits7: item.targetHits7,
                targetHits8: item.targetHits8
              }
            }
          )),
          scored,
          metrics: {
            chainBuilds,
            chainCacheHits,
            chainCacheSize: chainCache.size
          }
        };
      }
      function orderPitySeedChains(context, raw, candidates, targets, options) {
        const indexed = indexPitySeedChains(
          context,
          raw,
          candidates,
          targets,
          options
        );
        const scored = indexed.scored;
        scored.sort(compareSeedChainScores);
        return {
          candidates: scored.map((item) => Object.assign(
            {},
            item.candidate,
            { chain: item.chain.slice() }
          )),
          scored,
          metrics: indexed.metrics
        };
      }
      module.exports = {
        compareSeedChainScores,
        indexPitySeedChains,
        orderPitySeedChains,
        readLuckChain,
        scoreSeedChain
      };
    }
  });

  // awash/solve.js
  var require_solve = __commonJS({
    "awash/solve.js"(exports, module) {
      "use strict";
      var { loadAWash } = require_context();
      var { normalizeRoleStats } = require_role_stats();
      var RolePlanner = require_role_planner();
      var Sequence = require_sequence();
      var PityFrontier = require_pity_seed_frontier();
      var { findInitialRoutes } = require_fixed_chain_initial_route();
      var {
        solveSeedCheckpointQuality
      } = require_seed_checkpoint_quality();
      var {
        indexPitySeedChains
      } = require_seed_chain_order();
      function compareRoute(a, b) {
        for (const field of ["pills", "washes", "exchanges"]) {
          const difference = Number(a && a[field] || 0) - Number(b && b[field] || 0);
          if (difference) return difference;
        }
        return 0;
      }
      function targetOrderCandidates(targets, limit) {
        const ids = Array.from(new Set((targets || []).map(Number)));
        if (ids.length < 2) return [ids];
        const cap = Math.max(1, Number(limit) || 6);
        const out = [];
        const visit = (prefix, remaining) => {
          if (out.length >= cap) return;
          if (!remaining.length) {
            out.push(prefix);
            return;
          }
          for (let index = 0; index < remaining.length; index++) {
            visit(
              prefix.concat(remaining[index]),
              remaining.slice(0, index).concat(remaining.slice(index + 1))
            );
            if (out.length >= cap) return;
          }
        };
        visit([], ids);
        return out;
      }
      function normalizeCheckpoint(packet) {
        return Object.assign({}, packet, {
          prefixPills: Math.max(
            0,
            Number(packet.prefixPills != null ? packet.prefixPills : packet.prefixCost) || 0
          ),
          prefixWashes: Math.max(0, Number(packet.prefixWashes) || 0),
          prefixSteps: Array.isArray(packet.prefixSteps) ? packet.prefixSteps.slice() : []
        });
      }
      function currentZizhiList(raw) {
        const zizhi = Number(raw && raw.zizhi) || 153;
        return [zizhi >= 154 ? 154 : 153];
      }
      function pityZizhiList(raw) {
        return (Number(raw && raw.zizhi) || 153) >= 154 ? [154] : [153, 154];
      }
      function productionPityFrontierOptions(raw, targets, context, options) {
        const frontierOptions = options || {};
        return Object.assign({
          intervalSeeder: true,
          boundaryLanding: false,
          maxStates: 3e5,
          maxRounds: 0,
          maxWashes: 700,
          maxJump: 600,
          allowLongLock: true,
          chainLimit: 15,
          legacyMaxStates: 200,
          legacyMaxRounds: 1
        }, frontierOptions, {
          context,
          targetIds: targets,
          targetOrder: targets,
          zizhiList: frontierOptions.zizhiList || pityZizhiList(raw)
        });
      }
      function filterPitySeedsForRole(raw, seeds) {
        const startsFour = (Number(raw && raw.zizhi) || 153) >= 154;
        return (seeds || []).filter((seed) => {
          const zizhi = Number(seed.zizhi);
          if (startsFour) return zizhi === 154;
          if (zizhi === 153) {
            return (seed.keptTargetIds || []).length === 0;
          }
          return zizhi === 154;
        });
      }
      function classifyInfiniteSeedPackets(packets, raw) {
        const baseByKey = /* @__PURE__ */ new Map();
        const lockOneByKey = /* @__PURE__ */ new Map();
        const slotZizhi = currentZizhiList(raw)[0];
        for (const packet of packets || []) {
          if (!packet || !packet.checkpointRaw) continue;
          const zizhi = Number(packet.checkpointRaw.zizhi) || (Number(packet.slots) === 4 ? 154 : 153);
          const pins = (packet.pinTargetIds || []).map(Number).sort((a, b) => a - b);
          let key;
          if (slotZizhi === 153) {
            if (zizhi === 153 && pins.length === 0) {
              key = `${zizhi}:${Number(packet.seed)}`;
              const previous = baseByKey.get(key);
              const pills = Number(packet.prefixPills != null ? packet.prefixPills : packet.prefixCost) || 0;
              if (!previous || pills < previous._pills || pills === previous._pills && (Number(packet.prefixWashes) || 0) < previous._washes) {
                baseByKey.set(key, Object.assign({}, packet, {
                  _pills: pills,
                  _washes: Number(packet.prefixWashes) || 0
                }));
              }
            } else if (zizhi === 154 && pins.length === 1) {
              key = `${zizhi}:${Number(packet.seed)}:${pins[0]}`;
              const previous = lockOneByKey.get(key);
              const pills = Number(packet.prefixPills != null ? packet.prefixPills : packet.prefixCost) || 0;
              if (!previous || pills < previous._pills || pills === previous._pills && (Number(packet.prefixWashes) || 0) < previous._washes) {
                lockOneByKey.set(key, Object.assign({}, packet, {
                  _pills: pills,
                  _washes: Number(packet.prefixWashes) || 0
                }));
              }
            } else {
              continue;
            }
          } else {
            if (zizhi !== 154) continue;
            key = `${zizhi}:${Number(packet.seed)}:${Math.abs(Number(packet.advanceBars) || 0) % 2}:` + pins.join(",");
            const target = pins.length === 0 ? baseByKey : pins.length === 1 ? lockOneByKey : null;
            if (!target) continue;
            const previous = target.get(key);
            const pills = Number(packet.prefixPills != null ? packet.prefixPills : packet.prefixCost) || 0;
            if (!previous || pills < previous._pills || pills === previous._pills && (Number(packet.prefixWashes) || 0) < previous._washes) {
              target.set(key, Object.assign({}, packet, {
                _pills: pills,
                _washes: Number(packet.prefixWashes) || 0
              }));
            }
            continue;
          }
        }
        const clean = (packet) => {
          const copy = Object.assign({}, packet);
          delete copy._pills;
          delete copy._washes;
          return copy;
        };
        const base = Array.from(baseByKey.values()).map(clean);
        const chainBySeed = /* @__PURE__ */ new Map();
        for (const packet of base) {
          if (!chainBySeed.has(Number(packet.seed))) {
            chainBySeed.set(Number(packet.seed), packet.chain);
          }
        }
        const lockedOne = Array.from(lockOneByKey.values()).map(clean).map((packet) => {
          const baseChain = chainBySeed.get(Number(packet.seed));
          return Object.assign({}, packet, {
            chain: baseChain ? baseChain.slice() : packet.chain,
            variantOfSeed: baseChain ? Number(packet.seed) : null,
            reusesBaseSeed: !!baseChain
          });
        });
        return {
          base,
          lockedOne,
          all: base.concat(lockedOne)
        };
      }
      function selectInfiniteSeedPackets(packets, raw) {
        return classifyInfiniteSeedPackets(packets, raw).all;
      }
      function checkpointEngineState(context, checkpointRaw) {
        const zi = Number(checkpointRaw.zizhi);
        const zz = context.ZZ_DATA && context.ZZ_DATA[String(zi)];
        if (!zz || !context.WashSourceEngine || typeof context.WashSourceEngine.Engine !== "function") {
          throw new Error("\u65E0\u9650\u7F6E\u6362\u68C0\u67E5\u70B9\u7F3A\u5C11\u6D17\u8109\u5F15\u64CE\u6216\u8D44\u8D28\u6570\u636E");
        }
        const engine = new context.WashSourceEngine.Engine(
          context.TALENT_DATA,
          checkpointRaw,
          {
            slotCount: Number(zz.num_talent),
            pity: Number(zz.bd_zz),
            eat: Number(zz.eat_xisui),
            eligibleZi: zi,
            advancePerDraw: true,
            dlcMode: !!checkpointRaw.dlc_mode
          }
        );
        return engine.initialState(checkpointRaw);
      }
      function materializeInfiniteRoot(context, raw, targets, packet) {
        const item = normalizeCheckpoint(packet);
        const checkpointRaw = item.checkpointRaw;
        if (!checkpointRaw) {
          throw new Error("\u65E0\u9650\u7F6E\u6362\u79CD\u5B50\u5305\u7F3A\u5C11 checkpointRaw");
        }
        const checkpointState = checkpointEngineState(
          context,
          checkpointRaw
        );
        const state = item.checkpointState || checkpointState;
        const expectedStateKey = context.WashSourceEngine.stateKey(state);
        if (context.WashSourceEngine.stateKey(checkpointState) !== expectedStateKey) {
          throw new Error("\u65E0\u9650\u7F6E\u6362\u79CD\u5B50\u5305\u72B6\u6001\u4E0E checkpointRaw \u4E0D\u4E00\u81F4");
        }
        if (!item.checkpointState) {
          const replayed = context.WashSearchV2.replay(
            raw,
            targets,
            item.prefixSteps
          );
          if (replayed.finalStateKey !== expectedStateKey || replayed.pills !== item.prefixPills || replayed.washes !== item.prefixWashes) {
            throw new Error(
              "\u65E0\u9650\u7F6E\u6362\u524D\u7F00\u4E0E checkpointRaw \u4E0D\u4E00\u81F4"
            );
          }
        }
        const zi = Number(checkpointRaw.zizhi);
        const pins = (item.pinTargetIds || []).map(Number);
        return {
          source: "infinite-exchange",
          zizhi: zi,
          seed: Number(checkpointRaw.luck_seed),
          pills: item.prefixPills,
          washes: item.prefixWashes,
          exchanges: Math.max(1, Number(item.exchanges) || 1),
          steps: item.prefixSteps,
          state,
          lockIds: pins.filter((id) => state.talents.includes(id)),
          keptTargetIds: pins,
          pinTargetIds: pins,
          seedChain: Array.isArray(item.chain) ? item.chain.slice() : [],
          checkpointRaw,
          anchor: item.anchor || null,
          advanceBars: Number(item.advanceBars) || 0
        };
      }
      function materializePityRoots(context, raw, candidate, targets, options) {
        const base = PityFrontier.materializePityRoot(
          context,
          raw,
          candidate,
          targets,
          options
        );
        const root = Object.assign({}, base, {
          source: "pity",
          checkpointRaw: candidate.checkpointRaw,
          seedChain: Array.isArray(candidate.chain) ? candidate.chain.slice() : [],
          pinTargetIds: (candidate.keptTargetIds || []).slice()
        });
        const advanced = PityFrontier.advanceExchangeReadyRoot(
          context,
          raw,
          candidate,
          targets,
          options
        );
        return advanced ? [root, Object.assign({}, advanced, {
          seedChain: Array.isArray(candidate.chain) ? candidate.chain.slice() : []
        })] : [root];
      }
      function checkpointFromRoot(root) {
        if (!root || !root.checkpointRaw) return null;
        return {
          source: String(root.source || "seed"),
          raw: root.checkpointRaw,
          pills: Math.max(0, Number(root.pills) || 0),
          washes: Math.max(0, Number(root.washes) || 0),
          exchanges: Math.max(0, Number(root.exchanges) || 0),
          steps: Array.isArray(root.steps) ? root.steps.slice() : [],
          seedChain: Array.isArray(root.seedChain) ? root.seedChain.slice() : [],
          pinTargetIds: Array.isArray(root.pinTargetIds) ? root.pinTargetIds.slice() : Array.isArray(root.keptTargetIds) ? root.keptTargetIds.slice() : []
        };
      }
      function actualSlotCount(context, raw) {
        const zizhi = Number(raw && raw.zizhi) || 153;
        return Number(context.ZZ_DATA && context.ZZ_DATA[String(zizhi)] && context.ZZ_DATA[String(zizhi)].num_talent) || 0;
      }
      function attachRouteStepStates(context, raw, targets, result) {
        const route = result && result.route;
        if (!route || !Array.isArray(route.steps)) return result;
        try {
          const replayed = context.WashSearchV2.replay(
            raw,
            targets,
            route.steps,
            true
          );
          if (!replayed.ok || replayed.trace.length !== route.steps.length || replayed.pills !== Number(route.pills) || replayed.washes !== Number(route.washes)) return result;
          route.steps = route.steps.map((step, index) => Object.assign({}, step, {
            after: replayed.trace[index]
          }));
          route.finalTalents = replayed.trace.length ? replayed.trace[replayed.trace.length - 1].talents : [];
        } catch (_) {
        }
        return result;
      }
      async function solveJoint2(raw, targetIds, options) {
        const o = options || {};
        const context = o.context || loadAWash();
        const suppliedStats = raw.role_stats || {};
        raw = normalizeRoleStats(raw, context);
        const candidatePoolCorrected = Object.values(context.TALENT_DATA).some((talent) => {
          const limit = talent && talent.limits && talent.limits.sx_limit;
          if (!Array.isArray(limit) || limit.length !== 2) return false;
          const [attribute, minimum] = limit;
          return Number(suppliedStats[attribute]) >= Number(minimum) !== Number(raw.role_stats?.[attribute]) >= Number(minimum);
        });
        const sourceRaw = raw;
        const sourceZizhi = Number(raw && raw.zizhi) || 153;
        const upgradeLowSlot = actualSlotCount(context, raw) < 3;
        const originalLowSlotRaw = upgradeLowSlot ? Object.assign({}, raw, { talents: (raw.talents || []).map((item) => Object.assign({}, item)) }) : null;
        let selectedLowSlotRoute = false;
        if (upgradeLowSlot) {
          raw = Object.assign({}, raw, { zizhi: 153 });
        }
        const sessionCache = o.sessionCache && typeof o.sessionCache.get === "function" && typeof o.sessionCache.set === "function" ? o.sessionCache : /* @__PURE__ */ new Map();
        const targets = Array.from(new Set(
          (targetIds || []).map(Number)
        ));
        if (o.earlyReturnOnRoute && candidatePoolCorrected && !upgradeLowSlot && !raw.luck_seed_inited) {
          const startedAt = Date.now();
          try {
            const routes = await findInitialRoutes(raw, targets, {
              horizon: Number(o.horizon) || 2e3,
              topN: 6,
              limits: o.limits || {},
              runtime: o.runtime || {}
            });
            const route = routes.filter((item) => !(Number(o.budget) > 0) || Number(item.pills) <= Number(o.budget)).sort(compareRoute)[0];
            if (route) return attachRouteStepStates(context, raw, targets, {
              ok: true,
              status: "found",
              provenOptimal: false,
              strategy: "awash-route-search",
              searchMode: "direct-initial-route",
              route: Object.assign({}, route, {
                finalTalents: route.replay?.state?.talents || []
              }),
              metrics: {
                initializer: "corrected-pool-initial-route",
                directSearchElapsedMs: Date.now() - startedAt
              },
              stopReason: "corrected-pool-first-verified-route"
            });
          } catch (_) {
          }
        }
        let plan = o.plan || null;
        let firstMethod = plan && Array.isArray(plan.methodOrder) ? String(plan.methodOrder[0] || "") : "";
        let fixedRoot = null;
        let pityRoots = [];
        let infiniteRoots = [];
        let infiniteBaseRoots = [];
        let infiniteLockedOneRoots = [];
        const infinitePackets = [];
        let frontierSeeds = 0;
        let pityPreludePruned = 0;
        let infiniteFrontierSeeds = 0;
        let pityCandidates = [];
        let pityFrontierMetrics = null;
        let preliminaryInfiniteResult = null;
        let lockOneInfiniteResult = null;
        let infinitePhaseComplete = false;
        const infiniteMaterializationErrors = [];
        const sequenceMetrics = {
          cacheHits: 0,
          reads: 0
        };
        const backendHorizon = Number(o.horizon) || 2e3;
        let sharedUpperBoundPills = 0;
        let earlyRouteResult = null;
        const earlyReturnOnRoute = !!o.earlyReturnOnRoute;
        const qualityRequested = !!o.pityQuality || !!o.seedQuality;
        let nativePityQuality = qualityRequested;
        async function runCheckpointQuality(roots, overrides) {
          if (earlyReturnOnRoute && earlyRouteResult) {
            return earlyRouteResult;
          }
          if (!roots || !roots.length) {
            return null;
          }
          const options2 = overrides || {};
          const checkpoints = roots.map(checkpointFromRoot).filter(Boolean);
          if (!checkpoints.length) return null;
          const backend = typeof o.checkpointBackend === "function" ? o.checkpointBackend : (items, wanted, backendOptions) => solveSeedCheckpointQuality(
            raw,
            items,
            wanted,
            backendOptions
          );
          const requestedBudget = options2.budget == null ? sharedUpperBoundPills > 0 ? sharedUpperBoundPills : Number(o.budget) || 0 : Number(options2.budget) || 0;
          const orders = options2.targetOrders || targetOrderCandidates(
            targets,
            Number(o.targetOrderCandidates) || 3
          );
          let best = null;
          for (const targetOrder of orders) {
            const candidate = await backend(
              checkpoints,
              targets,
              {
                budget: requestedBudget > 0 ? requestedBudget : 0,
                concurrency: earlyReturnOnRoute ? Math.min(2, Number(o.concurrency) || 2) : Number(o.concurrency) || 16,
                horizon: backendHorizon,
                limits: o.limits || {},
                runtime: o.runtime || {},
                sessionCache,
                targetOrder,
                adaptiveHorizon: o.adaptiveHorizon !== false,
                stopOnFirstRoute: earlyReturnOnRoute,
                incumbentMaxRuntimeMs: earlyReturnOnRoute ? Math.min(
                  12e4,
                  Number(o.incumbentMaxRuntimeMs) || 12e4
                ) : Number(o.incumbentMaxRuntimeMs) || 3e5
              }
            );
            if (candidate && candidate.route && (!best || compareRoute(candidate.route, best.route) < 0)) {
              best = candidate;
              if (Number(candidate.route.pills) > 0) {
                sharedUpperBoundPills = Math.min(
                  sharedUpperBoundPills > 0 ? sharedUpperBoundPills : Infinity,
                  Number(candidate.route.pills)
                );
              }
            }
            if (earlyReturnOnRoute && candidate && candidate.route) {
              earlyRouteResult = candidate;
              break;
            }
          }
          return best;
        }
        if (raw && raw.luck_seed_inited) {
          plan = plan || {
            methodOrder: ["fixed-current-chain"],
            preferredMethod: "fixed-current-chain",
            allowsInfiniteExchange: false,
            allowsPity: false
          };
          fixedRoot = {
            source: "fixed-current-chain",
            checkpointRaw: raw,
            zizhi: Number(raw.zizhi),
            seed: Number(raw.luck_seed),
            pills: Math.max(0, Number(o.spentPills) || 0),
            washes: Math.max(0, Number(o.spentWashes) || 0),
            exchanges: Math.max(0, Number(o.spentExchanges) || 0),
            steps: Array.isArray(o.prefixSteps) ? o.prefixSteps.slice() : [],
            pinTargetIds: [],
            seedChain: []
          };
        } else if (raw) {
          if (!plan) {
            const sequenceCacheKey = `awash:sequence-plan:${JSON.stringify({
              seed: raw.seed,
              luck_seed: raw.luck_seed,
              luck_seed_inited: !!raw.luck_seed_inited,
              born_talent_rc: raw.born_talent_rc,
              tal_lucky: raw.tal_lucky,
              zizhi: raw.zizhi,
              dlc_mode: !!raw.dlc_mode,
              talents: (raw.talents || []).map((item) => ({
                id: Number(item && item.id != null ? item.id : item),
                locked: !!(item && item.locked)
              }))
            })}`;
            let sequence = sessionCache.get(sequenceCacheKey);
            if (sequence) {
              sequenceMetrics.cacheHits += 1;
            } else {
              sequenceMetrics.reads += 1;
              sequence = Sequence.readSequence(raw, {
                context,
                zi: Number(raw.zizhi) || 153,
                count: Number(o.count) || 40,
                cache: sessionCache
              });
              sessionCache.set(sequenceCacheKey, sequence);
            }
            plan = RolePlanner.selectPlan(raw, sequence, {
              context
            });
          }
          const methods = plan && Array.isArray(plan.methodOrder) ? plan.methodOrder : [];
          firstMethod = String(methods[0] || "");
          nativePityQuality = qualityRequested || methods.length === 1 && methods[0] === "pity";
          const collectQualityRoots = nativePityQuality || methods.includes("infinite-exchange");
          if (collectQualityRoots && methods.includes("infinite-exchange")) {
            const collectInfinite = (settings) => context.InfiniteSeedFrontier.enumerate(
              raw,
              targets,
              Object.assign({
                nMax: 100,
                count: 30,
                sequenceCache: sessionCache
              }, settings, {
                onSeed(packet) {
                  if (!packet) return;
                  infiniteFrontierSeeds++;
                  infinitePackets.push(packet);
                }
              })
            );
            collectInfinite(o.infiniteOptions || {});
            if (!infinitePackets.length && o.adaptiveFrontier !== false) {
              collectInfinite(Object.assign(
                {},
                o.infiniteOptions || {},
                { nMax: 300, count: 60 }
              ));
            }
            const batches = classifyInfiniteSeedPackets(
              infinitePackets,
              raw
            );
            const materialize = (packets, output) => {
              for (const packet of packets) {
                try {
                  output.push(materializeInfiniteRoot(
                    context,
                    raw,
                    targets,
                    packet
                  ));
                } catch (error) {
                  infiniteMaterializationErrors.push(
                    String(error && error.message || error)
                  );
                }
              }
            };
            materialize(batches.base, infiniteBaseRoots);
            materialize(
              batches.lockedOne,
              infiniteLockedOneRoots
            );
            infiniteRoots = infiniteBaseRoots.concat(
              infiniteLockedOneRoots
            );
          }
          if (firstMethod === "infinite-exchange" && (infiniteBaseRoots.length || infiniteLockedOneRoots.length)) {
            infinitePhaseComplete = true;
            if (infiniteBaseRoots.length) {
              preliminaryInfiniteResult = await runCheckpointQuality(
                infiniteBaseRoots,
                {
                  budget: 0
                }
              );
              if (preliminaryInfiniteResult && preliminaryInfiniteResult.ok && preliminaryInfiniteResult.route) {
                sharedUpperBoundPills = Math.min(
                  sharedUpperBoundPills > 0 ? sharedUpperBoundPills : Infinity,
                  Number(
                    preliminaryInfiniteResult.route.pills
                  ) || Infinity
                );
              }
            }
            if (infiniteLockedOneRoots.length) {
              lockOneInfiniteResult = await runCheckpointQuality(
                infiniteLockedOneRoots,
                {
                  budget: sharedUpperBoundPills > 0 ? sharedUpperBoundPills : 0
                }
              );
              if (lockOneInfiniteResult && lockOneInfiniteResult.ok && lockOneInfiniteResult.route) {
                sharedUpperBoundPills = Math.min(
                  sharedUpperBoundPills > 0 ? sharedUpperBoundPills : Infinity,
                  Number(lockOneInfiniteResult.route.pills) || Infinity
                );
                if (!preliminaryInfiniteResult || !preliminaryInfiniteResult.ok || compareRoute(
                  lockOneInfiniteResult.route,
                  preliminaryInfiniteResult.route
                ) < 0) {
                  preliminaryInfiniteResult = lockOneInfiniteResult;
                }
              }
            }
          }
          const shouldCollectPity = !earlyRouteResult && (nativePityQuality || methods.includes("infinite-exchange") && !infiniteRoots.length);
          if (shouldCollectPity && methods.includes("pity")) {
            const frontierOptions = productionPityFrontierOptions(
              raw,
              targets,
              context,
              o.frontierOptions
            );
            const pityOptions = Object.assign({}, frontierOptions, {
              cache: sessionCache,
              upperBoundPills: Number.isFinite(sharedUpperBoundPills) && sharedUpperBoundPills > 0 ? sharedUpperBoundPills : Number(o.frontierOptions && o.frontierOptions.upperBoundPills) || 0,
              allowLongLock: !!(o.frontierOptions && o.frontierOptions.allowLongLock)
            });
            const frontier = o.parallelPity && typeof PityFrontier.discoverPitySeedFrontierAsync === "function" ? await PityFrontier.discoverPitySeedFrontierAsync(
              raw,
              pityOptions
            ) : PityFrontier.discoverPitySeedFrontier(
              raw,
              pityOptions
            );
            pityFrontierMetrics = frontier.metrics || null;
            const rolePitySeeds = filterPitySeedsForRole(
              raw,
              frontier.seeds
            );
            frontierSeeds = rolePitySeeds.length;
            pityPreludePruned = Number(
              frontier.metrics && frontier.metrics.preludePruned
            ) || 0;
            pityCandidates = indexPitySeedChains(
              context,
              raw,
              rolePitySeeds,
              targets,
              { chainCache: sessionCache }
            ).candidates;
            pityRoots = pityCandidates.flatMap(
              (candidate) => materializePityRoots(
                context,
                raw,
                candidate,
                targets,
                o
              )
            );
          }
        }
        let result = null;
        let lowSlotResult = null;
        if (originalLowSlotRaw) {
          try {
            const startedAt = Date.now();
            const routes = await findInitialRoutes(
              originalLowSlotRaw,
              targets,
              {
                horizon: backendHorizon,
                topN: 6,
                limits: o.limits || {},
                runtime: o.runtime || {}
              }
            );
            const route = (routes || []).reduce((best, item) => !best || compareRoute(item, best) < 0 ? item : best, null);
            if (route) {
              lowSlotResult = {
                ok: true,
                status: "found",
                provenOptimal: false,
                route: Object.assign({}, route, {
                  finalTalents: route.replay && route.replay.state ? route.replay.state.talents : route.replay && route.replay.finalTalents || []
                }),
                metrics: {
                  initializer: "low-slot-joint-open-slot",
                  directSearchElapsedMs: Date.now() - startedAt
                },
                stopReason: "low-slot-open-slot-candidate"
              };
            }
          } catch (_) {
          }
        }
        const checkpointRoots = fixedRoot ? [fixedRoot] : firstMethod === "infinite-exchange" ? infinitePhaseComplete ? pityRoots.slice() : infiniteRoots.concat(pityRoots) : pityRoots.concat(infiniteRoots);
        if (checkpointRoots.length) {
          result = await runCheckpointQuality(checkpointRoots);
          if (fixedRoot && result && result.route) {
            result.route.seedCheckpointSource = "fixed-current-chain";
            result.route.seedCheckpointPills = 0;
            result.route.seedCheckpointWashes = 0;
            result.route.seedCheckpointSteps = [];
          }
        }
        if (preliminaryInfiniteResult && preliminaryInfiniteResult.ok && preliminaryInfiniteResult.route && (!result || !result.ok || !result.route || compareRoute(
          preliminaryInfiniteResult.route,
          result.route
        ) < 0)) {
          result = preliminaryInfiniteResult;
        }
        if (!result || !result.ok || !result.route) {
          const directStartedAt = Date.now();
          try {
            const directRoutes = await findInitialRoutes(
              raw,
              targets,
              {
                horizon: backendHorizon,
                topN: 6,
                limits: o.limits || {},
                runtime: o.runtime || {}
              }
            );
            const direct = (directRoutes || []).reduce((best, item) => !best || compareRoute(item, best) < 0 ? item : best, null);
            const budget = Number(o.budget);
            if (direct && (!Number.isFinite(budget) || budget <= 0 || Number(direct.pills) <= budget)) {
              result = {
                ok: true,
                status: "found",
                provenOptimal: false,
                route: Object.assign({}, direct, {
                  finalTalents: direct.replay && direct.replay.state && direct.replay.state.talents ? direct.replay.state.talents : []
                }),
                metrics: {
                  initializer: "direct-initial-route",
                  directSearchElapsedMs: Date.now() - directStartedAt
                },
                stopReason: "direct-initial-route-fallback"
              };
            } else if (result && result.metrics) {
              result.metrics.directSearchElapsedMs = Date.now() - directStartedAt;
            }
          } catch (error) {
            if (result && result.metrics) {
              result.metrics.directSearchElapsedMs = Date.now() - directStartedAt;
              result.metrics.directSearchError = String(
                error && error.message || error
              );
            }
          }
        }
        if (!result) {
          result = {
            ok: false,
            status: "no-route",
            provenOptimal: false,
            route: null,
            metrics: {},
            stopReason: "route-search-no-route"
          };
        }
        if (lowSlotResult && lowSlotResult.route && (!result || !result.route || compareRoute(lowSlotResult.route, result.route) <= 0)) {
          result = lowSlotResult;
          selectedLowSlotRoute = true;
        }
        result.metrics = result.metrics || {};
        result.metrics.pityFrontierSeeds = frontierSeeds;
        result.metrics.pityFrontierMetrics = pityFrontierMetrics;
        result.metrics.pityPreludePruned = pityPreludePruned;
        result.metrics.sharedUpperBoundPills = result.route ? Math.min(
          Number(sharedUpperBoundPills) || Infinity,
          Number(result.route.pills) || Infinity
        ) : Number.isFinite(sharedUpperBoundPills) && sharedUpperBoundPills > 0 ? sharedUpperBoundPills : null;
        if (result.metrics.sharedUpperBoundPills === Infinity) {
          result.metrics.sharedUpperBoundPills = null;
        }
        result.metrics.horizon = backendHorizon;
        result.metrics.sequenceCacheHits = sequenceMetrics.cacheHits;
        result.metrics.sequenceReads = sequenceMetrics.reads;
        result.metrics.preliminaryInfinitePills = preliminaryInfiniteResult && preliminaryInfiniteResult.route ? Number(preliminaryInfiniteResult.route.pills) || 0 : null;
        result.metrics.pityRootsMaterialized = pityRoots.length;
        result.metrics.infiniteFrontierSeeds = infiniteFrontierSeeds;
        result.metrics.infiniteRootsMaterialized = infiniteRoots.length;
        result.metrics.infiniteUniqueSeeds = new Set(
          infiniteRoots.map((root) => Number(root.seed) || 0)
        ).size;
        result.metrics.infiniteMaterializationFailures = infiniteMaterializationErrors.length;
        result.metrics.infiniteMaterializationError = infiniteMaterializationErrors[0] || "";
        result.plan = plan;
        if (upgradeLowSlot && result.route && !selectedLowSlotRoute && Array.isArray(result.route.steps)) {
          result.route.steps.unshift({
            op: "upgrade",
            fromZizhi: sourceZizhi,
            toZizhi: 153
          });
          result.searchMode = "low-slot-checkpoint-quality";
        }
        result.searchMode = selectedLowSlotRoute ? "low-slot-joint-open-slot" : fixedRoot ? "fixed-current-chain" : infiniteRoots.length ? "seed-quality" : pityRoots.length ? "pity-quality" : "route-search";
        if (upgradeLowSlot && result.route && !selectedLowSlotRoute) {
          result.searchMode = "low-slot-checkpoint-quality";
        }
        return attachRouteStepStates(context, upgradeLowSlot ? sourceRaw : raw, targets, Object.assign(
          {},
          result,
          { strategy: result.strategy || "awash-route-search" }
        ));
      }
      module.exports = {
        classifyInfiniteSeedPackets,
        currentZizhiList,
        filterPitySeedsForRole,
        pityZizhiList,
        solveJoint: solveJoint2,
        selectInfiniteSeedPackets
      };
    }
  });

  // awash/browser/worker_entry.js
  globalThis.__AWASH_BROWSER_RUNTIME__ = true;
  importScripts(
    "./sequence_rules.js",
    "./data.js",
    "./born_talent_data.js",
    "./battle_talent_data.js",
    "./life_hedao_data.js",
    "./extra_attr_data.js",
    "./equip_data.js",
    "./kongfu_data.js",
    "../role/role.js",
    "./wash_role_context.js",
    "./wash_route_engine.js",
    "./wash_source_engine.js",
    "../awash/sequence.js",
    "../awash/wash_search_core.js",
    "../awash/wash_fixed_chain.js",
    "../awash/infinite_seed_frontier.js",
    "../awash/initial_route_engine/data.js",
    "../awash/initial_route_engine/wasm_data.js",
    "../awash/initial_route_engine/core_glue.js"
  );
  var { solveJoint } = require_solve();
  self.onmessage = async (event) => {
    const message = event.data || {};
    if (message.type !== "search") return;
    try {
      const request = message.request || {};
      const options = Object.assign({
        horizon: 2e3,
        nMax: 100,
        fallbackNMax: 100,
        count: 30,
        pityQuality: true,
        seedQuality: true,
        concurrency: Math.min(2, Math.max(
          1,
          Number(navigator.hardwareConcurrency) || 2
        )),
        parallelPity: false
      }, request.options || {});
      options.parallelPity = false;
      const result = await solveJoint(
        request.raw || {},
        request.targets || [],
        options
      );
      self.postMessage({ type: "result", id: message.id, result });
    } catch (error) {
      self.postMessage({
        type: "error",
        id: message.id,
        error: String(error && error.stack || error)
      });
    }
  };
})();
