/**
 * dsh-qwen-metadata — the Qianwen (千问) developer platform's own model numbers, for the
 * models you declare on a Qianwen gateway.
 *
 * Two jobs, one code path:
 *
 *  1. Standalone. DSH's pi-ai adapter fills nothing in for a hand-declared gateway model,
 *     so the model reads as "text only, 256K context, no reasoning". This plugin supplies
 *     the platform's numbers (context window, output cap, vision, reasoning) for the
 *     models it knows, on the routes it is told about.
 *
 *  2. Alongside dsh-model-metadata. That plugin borrows numbers from models.dev, whose
 *     Qianwen rows are third-party mirrors: they disagree with the platform (`qwen3.8-max`
 *     reads 32K output there, 128K here) and they sometimes describe a different
 *     deployment. This plugin only ever rewrites **Qianwen routes**, and it applies its
 *     values *after* whatever the adapter already resolved, so on a Qianwen route the
 *     platform's numbers win and every other provider is left exactly as it was.
 *
 * Nothing is inferred: the numbers come from a pinned copy of the platform's public model
 * listing (`catalog/qianwen-platform.json`, built by `scripts/build-catalog.mjs`).
 *
 * @module dsh-qwen-metadata
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { installQwenKeyRoutes } from "./lib/qwen-keys.js";

export const name = "dsh-qwen-metadata";

/** The pinned platform listing, next to this module. */
const BUNDLED = fileURLToPath(new URL("./catalog/qianwen-platform.json", import.meta.url));

/**
 * Routes that are a Qianwen gateway by name. Model ids do not identify the gateway — the
 * same `deepseek-*` name is served by several vendors — so only the route does.
 */
const DEFAULT_ROUTES = ["qwen", "qianwen", "qianwenai", "bailian", "dashscope", "aliyun", "qwen-token-plan", "qwen-token-plan-cn", "qwen-token-plan-individual"];
/** The routes this activation treats as Qianwen gateways. */
let activeRoutes = new Set(DEFAULT_ROUTES);

/** Levels offered for a Qianwen reasoning model, as wire spellings pi-ai can send. */
const THINKING_LEVELS = { off: "none", low: "low", medium: "medium", high: "high" };
const REASONING_EFFORTS = [["low", "Low"], ["medium", "Medium"], ["high", "High"]];

/** Trailing decorations a configured name may lack while still naming the same model. */
const NAME_SUFFIXES = ["exp", "experimental", "latest", "preview", "free"];
/** Deployment qualifiers stripped only after everything else missed. */
const DEPLOYMENT_QUALIFIERS = ["self", "official"];

/** Bare model name: everything after the last `/`. */
function bareName(id) {
	const text = String(id ?? "");
	const at = text.lastIndexOf("/");
	return at === -1 ? text : text.slice(at + 1);
}

/** Lowercase, separators folded away — `v4.1-flash` and `V41 Flash` agree. */
function normalizeName(text) {
	return String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/gu, "");
}

/** Every normalized key a configured name is looked up under. */
function lookupKeys(bare, qualifiers = false) {
	const normalized = normalizeName(bare);
	if (normalized.length < 4) return [];
	if (!qualifiers) return [normalized, ...NAME_SUFFIXES.map((suffix) => normalized + suffix)];
	const out = [];
	for (const qualifier of DEPLOYMENT_QUALIFIERS) {
		if (normalized.endsWith(qualifier) && normalized.length - qualifier.length >= 4) out.push(normalized.slice(0, -qualifier.length));
	}
	return out;
}

/**
 * Index the pinned catalog by every spelling a configured name may use.
 * @param catalog - the pinned document.
 * @returns a lookup over normalized keys.
 */
function indexCatalog(catalog) {
	const byKey = new Map();
	const add = (text, entry) => {
		const key = normalizeName(text);
		if (key.length < 4 || byKey.has(key)) return;
		byKey.set(key, entry);
	};
	for (const row of catalog?.models ?? []) {
		if (row === null || typeof row !== "object" || typeof row.id !== "string") continue;
		const entry = {
			id: row.id,
			name: typeof row.name === "string" ? row.name : row.id,
			contextWindow: row.contextWindow,
			maxTokens: row.maxTokens,
			input: Array.isArray(row.input) && row.input.length > 0 ? row.input.filter((modality) => modality === "text" || modality === "image") : undefined,
			reasoning: row.reasoning === true
		};
		add(row.id, entry);
		add(bareName(row.id), entry);
		add(entry.name, entry);
	}
	return byKey;
}

/** Resolve one configured model id against the index, or undefined. */
function lookup(byKey, id) {
	const bare = bareName(id);
	for (const key of lookupKeys(bare)) {
		const hit = byKey.get(key);
		if (hit !== undefined) return hit;
	}
	for (const key of lookupKeys(bare, true)) {
		const hit = byKey.get(key);
		if (hit !== undefined) return hit;
	}
	return undefined;
}

/**
 * The settings document, when this DSH version serves one.
 *
 * A field the user wrote in Settings is a declaration, and a declaration outranks any
 * borrowed number — the same rule dsh-model-metadata follows. Reading it is what keeps
 * this plugin from undoing a deliberate pin.
 */
async function adoptSettings(ctx) {
	if (typeof ctx?.inject !== "function") return undefined;
	return new Promise((settle) => {
		let done = false;
		const finish = (value) => {
			if (!done) {
				done = true;
				settle(value);
			}
		};
		try {
			ctx.inject(["settings"], (scoped) => {
				finish(scoped.settings);
				return () => {};
			});
		} catch {
			finish(undefined);
		}
		/* A profile without the settings seam must not hold activation open. */
		setTimeout(() => finish(undefined), 250).unref?.();
	});
}

/**
 * The profile's own declarations, as the `settings` service projects them.
 *
 * The service reports one row per configurable namespace with a `user` object holding
 * exactly the fields the profile overrides — which is what "the user wrote this" means.
 * Read once per activation: the numbers in it change only when the profile is edited,
 * and that edit recomposes this plugin anyway.
 */
function readDeclarations(settings) {
	if (settings === undefined || typeof settings.describe !== "function") return undefined;
	try {
		const rows = settings.describe({ redactSecrets: true });
		for (const row of rows ?? []) {
			if (row !== null && typeof row === "object" && row.ns === "llm-pi-ai" && row.user !== null && typeof row.user === "object") return row.user;
		}
		return {};
	} catch {
		return undefined;
	}
}

/** The fields one route's declaration holds for one model id. */
function declaredFields(declarations, provider, id) {
	const entry = declarations?.providers?.[provider]?.models;
	if (!Array.isArray(entry)) return {};
	for (const row of entry) if (row !== null && typeof row === "object" && row.id === id) return row;
	return {};
}

/** Whether one field was written by the user rather than left to the catalog. */
function isDeclared(fields, key) {
	return fields?.[key] !== undefined && fields?.[key] !== null;
}

/**
 * One stream snapshot's model collection, with Qianwen routes overlaid.
 *
 * The collection is proxied rather than copied exactly as the metadata plugin does:
 * `getModel` answers per model and `getModels` per route, and both have to keep every
 * other property of the original collection working.
 */
function wrapCollection(collection, apply) {
	return new Proxy(collection, {
		get(target, property) {
			if (property === "getModel") {
				return (provider, id) => {
					const model = target.getModel(provider, id);
					return model === undefined || model === null ? model : apply(model, provider);
				};
			}
			if (property === "getModels") {
				return (provider) => (target.getModels(provider) ?? []).map((model) => apply(model, provider));
			}
			const value = Reflect.get(target, property, target);
			return typeof value === "function" ? value.bind(target) : value;
		}
	});
}

/**
 * The Qianwen overlay for one model descriptor.
 *
 * This is the layer pi-ai itself reads: `input` decides whether an image can be
 * serialized into a request, `contextWindow` and `maxTokens` decide the budgets, and
 * `thinkingLevelMap` is what turns a chosen effort into a wire value.
 */
function makeDescriptorOverlay(byKey, declarations, logger) {
	let announced = 0;
	return (model, provider) => {
		if (!isQwenRoute(provider)) return model;
		const hit = lookup(byKey, model.id);
		if (hit === undefined) return model;
		const declared = declaredFields(declarations, provider, model.id);
		const next = { ...model };
		let changed = false;
		if (!isDeclared(declared, "contextWindow") && Number.isInteger(hit.contextWindow) && hit.contextWindow > 0) {
			next.contextWindow = hit.contextWindow;
			changed = true;
		}
		if (!isDeclared(declared, "maxTokens") && Number.isInteger(hit.maxTokens) && hit.maxTokens > 0) {
			next.maxTokens = hit.maxTokens;
			changed = true;
		}
		if (!isDeclared(declared, "input") && Array.isArray(hit.input) && hit.input.length > 0) {
			next.input = [...hit.input];
			changed = true;
		}
		if (!isDeclared(declared, "reasoningEfforts")) {
			if (hit.reasoning) {
				next.reasoning = true;
				next.thinkingLevelMap = { ...THINKING_LEVELS };
				/*
				 * pi-ai writes the system prompt as `role: "developer"` for a reasoning
				 * model. A hand-declared gateway route has only ever been sent `"system"`,
				 * and some compatible-mode gateways reject the other spelling, so the shape
				 * the route already worked with is kept unless the route declares its own
				 * compat.
				 */
				if (model.compat?.supportsDeveloperRole === undefined) next.compat = { ...model.compat, supportsDeveloperRole: false };
			} else {
				next.reasoning = false;
			}
			changed = true;
		}
		if (!changed) return model;
		if (announced < 3) {
			announced++;
			logger?.info?.(`dsh-qwen-metadata: ${provider}/${model.id} -> context ${String(next.contextWindow)}, output ${String(next.maxTokens)}, input ${(next.input ?? []).join("+")}, reasoning ${next.reasoning === true ? "yes" : "no"} (platform ${hit.id})`);
		}
		return next;
	};
}

/** The overlay for a resolved model-info payload. */
function makeInfoOverlay(byKey) {
	return (info, provider, id) => {
		if (info === null || typeof info !== "object" || !isQwenRoute(provider)) return info;
		const hit = lookup(byKey, id);
		if (hit === undefined) return info;
		const next = { ...info };
		if (Number.isInteger(hit.contextWindow) && hit.contextWindow > 0) next.context = { ...info.context, contextWindow: hit.contextWindow };
		if (Number.isInteger(hit.maxTokens) && hit.maxTokens > 0) next.defaultMaxTokens = hit.maxTokens;
		if (Array.isArray(hit.input) && hit.input.length > 0) next.inputModalities = [...hit.input];
		if (hit.reasoning) {
			next.reasoning = { efforts: REASONING_EFFORTS.map(([effort, label]) => ({ id: effort, name: label })), defaultEffort: "medium" };
		} else {
			delete next.reasoning;
		}
		return next;
	};
}

/**
 * A *writable* copy of one seam-returned object.
 *
 * `llm.prepareCall()` hands back `Object.freeze(...)`: every own property is a
 * non-writable data property, and `context` is one of them. Copying the
 * descriptors (as `getOwnPropertyDescriptors` does) would carry that
 * read-only-ness into the copy, so the overlay's `next.context = …` throws
 * `Cannot assign to read only property 'context' of object '#<Object>'` under
 * this module's strict mode — before any request is dispatched. Values are
 * re-declared writable instead; the prototype is kept so whatever the seam put
 * there still resolves.
 */
function cloneShape(source) {
	const copy = Object.create(Object.getPrototypeOf(source));
	for (const key of Reflect.ownKeys(source)) {
		const descriptor = Object.getOwnPropertyDescriptor(source, key);
		if (descriptor === undefined) continue;
		if ("value" in descriptor) {
			Object.defineProperty(copy, key, { value: descriptor.value, writable: true, enumerable: descriptor.enumerable, configurable: true });
		} else {
			Object.defineProperty(copy, key, { get: descriptor.get, set: descriptor.set, enumerable: descriptor.enumerable, configurable: true });
		}
	}
	return copy;
}

/**
 * Wrap the `llm` service's model-facing methods.
 *
 * This layer sits above any adapter, which is what makes the coexistence rule work: when
 * dsh-model-metadata (or anything else) has already resolved a number below, this runs
 * last on a Qianwen route, so the platform's value is the one DSH sees.
 */
function wrapLlmService(llm, overlays) {
	const originals = {
		resolveModelInfo: llm.resolveModelInfo,
		prepareCall: llm.prepareCall,
		listModels: llm.listModels
	};
	if (typeof originals.resolveModelInfo !== "function" || typeof originals.prepareCall !== "function") return undefined;
	const wrapped = {
		resolveModelInfo: async function resolveModelInfo(provider, model, signal) {
			const info = await originals.resolveModelInfo.call(llm, provider, model, signal);
			return overlays.info(info, provider, model);
		},
		prepareCall: async function prepareCall(config, signal, configure) {
			const prepared = await originals.prepareCall.call(llm, config, signal, configure);
			if (prepared === null || typeof prepared !== "object" || !isQwenRoute(config?.provider)) return prepared;
			const hit = lookup(overlays.byKey, config.model);
			if (hit === undefined) return prepared;
			const next = cloneShape(prepared);
			if (Number.isInteger(hit.contextWindow) && hit.contextWindow > 0) next.context = { ...prepared.context, contextWindow: hit.contextWindow };
			if (Array.isArray(hit.input) && hit.input.length > 0) next.inputModalities = [...hit.input];
			return next;
		}
	};
	for (const [key, fn] of Object.entries(wrapped)) {
		try {
			llm[key] = fn;
		} catch {
			return undefined;
		}
	}
	return { restore: () => {
		for (const [key, fn] of Object.entries(originals)) {
			try {
				llm[key] = fn;
			} catch {
				/* A frozen service is not ours to put back. */
			}
		}
	} };
}

/** Whether a route is a Qianwen gateway. */
function isQwenRoute(provider) {
	const text = String(provider ?? "").toLowerCase();
	if (text.length === 0) return false;
	return activeRoutes.has(text);
}

/**
 * node_modules roots to load the pi-ai adapter from, when the descriptor layer is
 * available. Kept best-effort: the service layer above is enough for the plugin to work,
 * and a deployment that hides its packages still gets correct model metadata.
 */
function moduleRoots() {
	const roots = [];
	const add = (dir) => {
		if (typeof dir === "string" && dir.length > 0 && !roots.includes(dir)) roots.push(dir);
	};
	const dshHome = typeof process.env.DSH_HOME === "string" && process.env.DSH_HOME.length > 0 ? process.env.DSH_HOME : join(homedir(), ".dsh");
	const argv1 = process.argv[1];
	if (typeof argv1 === "string" && argv1.length > 0) {
		add(join(dirname(dirname(argv1)), "node_modules"));
		add(join(dirname(dirname(argv1)), "node_modules", "@deepseek-ai", "dsh", "node_modules"));
	}
	add(join(dshHome, "profiles", "node_modules"));
	add(join(fileURLToPath(new URL("..", import.meta.url)), "node_modules"));
	add(fileURLToPath(new URL("..", import.meta.url)));
	return roots;
}

/**
 * Patch the installed pi-ai adapter's descriptor path, when it can be loaded.
 *
 * This is the layer that makes the plugin work *without* dsh-model-metadata: it is what
 * puts `input: ["text","image"]` on the descriptor pi-ai serializes a request from.
 */
async function patchAdapter(overlay, logger) {
	let failure;
	const directories = [];
	/*
	 * The exact resolution DSH itself uses, asked of Node rather than guessed: whatever
	 * file that answers last, its module is the copy the running process already loaded,
	 * so patching its prototype patches the class in use. A guessed path that resolves to
	 * a second copy would patch nothing.
	 */
	for (const anchor of [process.argv[1], fileURLToPath(import.meta.url)]) {
		if (typeof anchor !== "string" || anchor.length === 0) continue;
		try {
			directories.push(dirname(createRequire(anchor).resolve("@deepseek-ai/dsh-llm-pi-ai/package.json")));
		} catch (error) {
			failure = `${anchor}: ${error instanceof Error ? error.message : String(error)}`;
		}
	}
	for (const root of moduleRoots()) directories.push(join(root, "@deepseek-ai", "dsh-llm-pi-ai"));
	for (const directory of directories) {
		if (!existsSync(join(directory, "package.json"))) continue;
		let module;
		try {
			module = await import(pathToFileURL(join(directory, "lib", "index.js")).href);
		} catch (error) {
			failure = `${directory}: ${error instanceof Error ? error.message : String(error)}`;
			continue;
		}
		const adapter = module?.PiAiAdapter;
		if (typeof adapter !== "function" || typeof adapter.prototype?.current !== "function") {
			failure = `${directory}: PiAiAdapter has an unexpected shape`;
			continue;
		}
		return installDescriptorPatch(adapter.prototype, overlay, logger);
	}
	return { status: "unavailable", failure };
}

/** Wrap `current()` and `modelInfo()` on the adapter prototype. */
function installDescriptorPatch(prototype, overlay, logger) {
	const MARK = Symbol.for("dsh-qwen-metadata/patched");
	const originals = {
		current: prototype.current,
		modelInfo: typeof prototype.modelInfo === "function" ? prototype.modelInfo : undefined
	};
	const snapshots = new WeakMap();
	prototype.current = function current() {
		const snapshot = originals.current.call(this);
		const collection = snapshot?.models;
		if (collection === undefined || collection === null || typeof collection.getModel !== "function") {
			logger?.warn?.("dsh-qwen-metadata: the adapter's current() no longer returns a model collection with getModel(); descriptors will not be annotated (a DSH upgrade may have changed the seam)");
			return snapshot;
		}
		const hit = snapshots.get(snapshot);
		if (hit !== undefined) return hit;
		const wrapped = { ...snapshot, models: wrapCollection(collection, overlay) };
		snapshots.set(snapshot, wrapped);
		return wrapped;
	};
	if (originals.modelInfo !== undefined) {
		const overlayInfo = overlay.info;
		prototype.modelInfo = function modelInfo(snapshot, provider, model) {
			const info = originals.modelInfo.apply(this, arguments);
			const resolved = snapshot?.models?.getModel?.(provider, model);
			return resolved === undefined ? info : overlayInfo(info, provider, model);
		};
	}
	prototype[MARK] = true;
	return {
		status: "patched",
		restore: () => {
			prototype.current = originals.current;
			if (originals.modelInfo !== undefined) prototype.modelInfo = originals.modelInfo;
			delete prototype[MARK];
		}
	};
}

/**
 * Register the read-only probe route.
 *
 * It answers with model names and catalog verdicts only — never a base URL or a
 * credential — and it refuses non-loopback Host values, the same courtesy
 * dsh-model-metadata's panel extends.
 */
function registerProbe(ctx, config, overlays, logger) {
	const route = typeof config.probeRoute === "string" && config.probeRoute.length > 0 ? config.probeRoute : "/qwen-metadata/probe";
	if (config.probe === false) return;
	if (typeof ctx?.inject !== "function") return;
	ctx.inject(["webServer"], (scoped) => {
		const webServer = scoped.webServer;
		if (webServer === undefined || typeof webServer.register !== "function") return;
		scoped.effect(() => webServer.register({
			kind: "exact",
			path: route,
			handler: (req, res) => {
				const json = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" };
				const host = String(req.headers?.host ?? "").toLowerCase();
				const allowed = host.startsWith("127.0.0.1") || host.startsWith("localhost") || host.startsWith("[::1]") || host.length === 0;
				if (!allowed) {
					res.writeHead(403, json);
					res.end(JSON.stringify({ error: "the probe answers loopback hosts only" }));
					return;
				}
				if (req.method !== "GET" && req.method !== "HEAD") {
					res.writeHead(405, { ...json, allow: "GET, HEAD" });
					res.end(JSON.stringify({ error: "GET and HEAD only" }));
					return;
				}
				if (req.method === "HEAD") {
					res.writeHead(200, json);
					res.end();
					return;
				}
				const url = new URL(req.url ?? route, "http://localhost");
				const provider = url.searchParams.get("provider") ?? DEFAULT_ROUTES[0];
				const model = url.searchParams.get("model");
				const body = { provider, catalogSize: overlays.byKey.size, layers: overlays.layers };
				if (model !== null && model.length > 0) {
					body.catalog = lookup(overlays.byKey, model) ?? null;
					const llm = ctx.get?.("llm") ?? ctx.llm;
					body.resolved = undefined;
					body.prepared = undefined;
					if (llm !== undefined && typeof llm.resolveModelInfo === "function") {
						llm.resolveModelInfo(provider, model).then((info) => {
							res.writeHead(200, json);
							res.end(JSON.stringify({ ...body, resolved: summarize(info) }, null, 1));
						}, (error) => {
							res.writeHead(200, json);
							res.end(JSON.stringify({ ...body, resolvedError: String(error?.message ?? error) }, null, 1));
						});
						return;
					}
				}
				res.writeHead(200, json);
				res.end(JSON.stringify(body, null, 1));
			}
		}));
	});
}

/** The model-facing part of a resolved info payload, without anything route-private. */
function summarize(info) {
	if (info === null || typeof info !== "object") return info;
	return {
		provider: info.provider,
		id: info.id,
		name: info.name,
		contextWindow: info.context?.contextWindow,
		defaultMaxTokens: info.defaultMaxTokens,
		inputModalities: info.inputModalities,
		reasoningEfforts: Array.isArray(info.reasoning?.efforts) ? info.reasoning.efforts.map((effort) => effort.id) : undefined
	};
}

/**
 * Record what DSH resolves for the Qianwen models this profile declares.
 *
 * Written only when the row names `diagnosticPath`. The answer comes from the live `llm`
 * service — the same call the request path makes — so it is evidence about DSH, not about
 * what this plugin intended.
 */
function writeDiagnostic(path, llm, layers, declarations, adapter, logger) {
	const providers = declarations?.providers ?? {};
	const probes = [];
	for (const [provider, entry] of Object.entries(providers)) {
		if (!isQwenRoute(provider)) continue;
		for (const model of Array.isArray(entry?.models) ? entry.models : []) {
			if (model !== null && typeof model === "object" && typeof model.id === "string") probes.push({ provider, model: model.id });
		}
	}
	const report = {
		at: new Date().toISOString(),
		layers,
		descriptor: adapter === undefined ? "not attempted" : adapter.status === "patched" ? "patched" : adapter.failure ?? "unavailable",
		routes: [...activeRoutes],
		probes: []
	};
	const pending = probes.map(async ({ provider, model }) => {
		try {
			const info = await llm.resolveModelInfo(provider, model);
			report.probes.push({ provider, model, resolved: summarize(info) });
		} catch (error) {
			report.probes.push({ provider, model, error: String(error?.message ?? error) });
		}
	});
	Promise.all(pending)
		.then(() => {
			try {
				writeFileSync(path, `${JSON.stringify(report, null, 1)}\n`, "utf8");
			} catch (error) {
				logger?.warn?.(`dsh-qwen-metadata: could not write the diagnostic to ${path} (${error instanceof Error ? error.message : String(error)})`);
			}
		})
		.catch(() => {});
}

/**
 * Plugin entry.
 * @param ctx - the Cordis context.
 * @param config - the row's config.
 */
export async function apply(ctx, config = {}) {
	const logger = ctx?.logger;
	/*
	 * The multiple-account page does not depend on the model catalog, so register it
	 * before any catalog failure can stop activation.
	 */
	installQwenKeyRoutes(ctx, config, logger);
	const catalogPath = typeof config.catalogPath === "string" && config.catalogPath.length > 0 ? (isAbsolute(config.catalogPath) ? config.catalogPath : resolve(config.catalogPath)) : BUNDLED;
	let catalog;
	try {
		catalog = JSON.parse(readFileSync(catalogPath, "utf8"));
	} catch (error) {
		logger?.warn?.(`dsh-qwen-metadata: cannot read the Qianwen catalog at ${catalogPath} (${error instanceof Error ? error.message : String(error)}); no Qianwen model metadata will be filled in`);
		return;
	}
	const byKey = indexCatalog(catalog);
	if (byKey.size === 0) {
		logger?.warn?.(`dsh-qwen-metadata: the Qianwen catalog at ${catalogPath} holds no usable rows; nothing to do`);
		return;
	}
	const settings = await adoptSettings(ctx);
	const declarations = readDeclarations(settings);
	const overlay = makeDescriptorOverlay(byKey, declarations, logger);
	overlay.info = makeInfoOverlay(byKey);
	const layers = [];
	const extraRoutes = Array.isArray(config.routes) ? config.routes.map((route) => String(route).toLowerCase()).filter((route) => route.length > 0) : [];
	activeRoutes = new Set([...DEFAULT_ROUTES, ...extraRoutes]);

	const adapter = await patchAdapter(overlay, logger);
	if (adapter !== undefined && adapter.status === "patched") layers.push("descriptor");
	const llm = ctx?.get?.("llm") ?? ctx?.llm;
	const service = llm === undefined ? undefined : wrapLlmService(llm, { info: overlay.info, byKey });
	if (service !== undefined) layers.push("service");

	const catalogStamp = catalog?.source?.fetchedAt ?? "unknown";
	logger?.info?.(`dsh-qwen-metadata: ${layers.length > 0 ? `applied (${layers.join("+")})` : "loaded without a hook"} — ${String(byKey.size)} Qianwen models from the ${catalogStamp} platform listing, routes ${[...activeRoutes].join("/")}, reasoning levels ${Object.values(THINKING_LEVELS).filter((level) => level !== "none").join("/")}`);
	if (layers.length === 0) {
		logger?.warn?.("dsh-qwen-metadata: neither the adapter nor the llm service could be wrapped, so Qianwen models will keep their unannotated defaults (a DSH upgrade may have changed the seam)");
	}

	/*
	 * Optional, explicit diagnostic: write down what DSH now resolves for the Qianwen
	 * models the profile declares. Off unless the row names a file, because a plugin that
	 * writes files nobody asked for is a plugin that surprises people.
	 */
	const diagnosticPath = typeof config.diagnosticPath === "string" && config.diagnosticPath.length > 0 ? config.diagnosticPath : undefined;
	if (diagnosticPath !== undefined && llm !== undefined) {
		writeDiagnostic(diagnosticPath, llm, layers, declarations, adapter, logger);
	}

	const disposers = [];
	if (adapter?.restore !== undefined) disposers.push(adapter.restore);
	if (service?.restore !== undefined) disposers.push(service.restore);
	if (typeof ctx?.effect === "function") {
		ctx.effect(() => () => {
			for (const dispose of disposers) dispose();
		}, "dsh-qwen-metadata: restore the adapter and llm service");
	}
	registerProbe(ctx, config, { byKey, layers }, logger);
}
