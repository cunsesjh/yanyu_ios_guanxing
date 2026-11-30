"use strict";
(() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __commonJS = (cb, mod) => function __require() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };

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

  // awash-shim:/Users/cunses/Documents/ChatGPT/guanxing/awash/browser/node_shims.js?export=os
  var require_node_shims2 = __commonJS({
    "awash-shim:/Users/cunses/Documents/ChatGPT/guanxing/awash/browser/node_shims.js?export=os"(exports, module) {
      module.exports = require_node_shims().os;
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

  // awash/seed_checkpoint_quality.js
  var require_seed_checkpoint_quality = __commonJS({
    "awash/seed_checkpoint_quality.js"(exports, module) {
      "use strict";
      var os = require_node_shims2();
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

  // awash/browser/checkpoint_worker_entry.js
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
  require_seed_checkpoint_quality();
  self.onmessage = async (event) => {
    const message = event.data || {};
    try {
      if (typeof globalThis.__awashRunCheckpoint !== "function") {
        throw new Error("\u6D4F\u89C8\u5668\u68C0\u67E5\u70B9\u6267\u884C\u5668\u5C1A\u672A\u521D\u59CB\u5316");
      }
      const result = await globalThis.__awashRunCheckpoint(
        message.data || {}
      );
      self.postMessage({ id: message.id, result });
    } catch (error) {
      self.postMessage({
        id: message.id,
        result: {
          ok: false,
          status: "worker-error",
          stopReason: "checkpoint-worker-error",
          error: String(error && error.message || error)
        }
      });
    }
  };
})();
