/**
 * Multi-account key switching for the Qianwen provider route.
 *
 * The pi-ai adapter resolves one credential reference per provider route, and that
 * reference is read on every request. Keeping several keys therefore needs only two
 * things: a private list of saved keys (credential records under `qwen-metadata/*`) and
 * a way to write the chosen one into the route's reference (`QWEN_API_KEY` by default).
 * The switch is visible on the very next request — no restart and no config edit.
 *
 * The browser half talks to this module through one Connection Fetch route. No key
 * value ever travels back to the browser after it is saved; only masked previews do.
 *
 * @module dsh-qwen-metadata/keys
 */
import { randomUUID } from "node:crypto";

/** Connection route the browser half calls. It must match the client constants. */
export const KEY_RPC_PATH = "/api/qwen-metadata-keys";
export const KEY_RPC_ENDPOINT = "qwen-metadata-keys";

/** Credential store namespace for the saved-key list. */
const RECORD_SCOPE = "qwen-metadata";

/** The reference the preset provider row names. */
export const DEFAULT_KEY_REF = "QWEN_API_KEY";

const MAX_ENTRIES = 50;
const LABEL_MAX = 64;
const KEY_MIN = 8;
const KEY_MAX = 512;
const REF_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RECORD_ID_PATTERN = /^[a-z][a-z0-9-]{1,63}$/;
const PRINTABLE_KEY_PATTERN = /^[\x21-\x7e]+$/u;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/u;

class KeySwitchError extends Error {
	constructor(code, message) {
		super(message);
		this.name = "KeySwitchError";
		this.code = code;
	}
}

/** A safe preview of a key; the plaintext stays on the Host after saving. */
export function maskKey(key) {
	if (typeof key !== "string" || key.length === 0) return "";
	if (key.length <= 12) return `••••${key.slice(-2)}`;
	if (key.length < 24) return `${key.slice(0, 2)}…${key.slice(-2)}`;
	return `${key.slice(0, 4)}…${key.slice(-4)}`;
}

function normalizeLabel(value) {
	if (typeof value !== "string") throw new KeySwitchError("invalid-label", "名称格式不正确。");
	const label = value.trim();
	if (label.length === 0 || label.length > LABEL_MAX) {
		throw new KeySwitchError("invalid-label", `名称需要 1–${String(LABEL_MAX)} 个字符。`);
	}
	if (CONTROL_CHARACTERS.test(label)) throw new KeySwitchError("invalid-label", "名称不能包含控制字符。");
	return label;
}

function normalizeKey(value) {
	if (typeof value !== "string") throw new KeySwitchError("invalid-key", "API Key 格式不正确。");
	const key = value.trim();
	if (key.length < KEY_MIN || key.length > KEY_MAX) {
		throw new KeySwitchError("invalid-key", `API Key 需要 ${String(KEY_MIN)}–${String(KEY_MAX)} 个字符。`);
	}
	if (!PRINTABLE_KEY_PATTERN.test(key)) throw new KeySwitchError("invalid-key", "API Key 只能包含可见字符，且不能包含空白。");
	return key;
}

function newRecordId(randomId) {
	const raw = String(randomId()).toLowerCase().replace(/[^a-z0-9-]/gu, "");
	const id = `k-${raw}`;
	if (!RECORD_ID_PATTERN.test(id)) throw new KeySwitchError("internal", "无法生成合法的记录标识。");
	return id;
}

function recordKeyOf(id) {
	if (!RECORD_ID_PATTERN.test(id)) throw new KeySwitchError("invalid-record-id", "记录标识不合法。");
	return `${RECORD_SCOPE}/${id}`;
}

/** Every saved key under our record scope, in creation order. */
export async function readEntries(credentials) {
	let infos;
	try {
		infos = await credentials.listRecords();
	} catch {
		throw new KeySwitchError(
			"store-unreadable",
			"凭据库里有记录无法解析，请检查 .credentials.yaml 的 records 段。"
		);
	}
	const entries = [];
	for (const info of Array.isArray(infos) ? infos : []) {
		const key = typeof info?.key === "string" ? info.key : String(info?.key ?? "");
		if (!key.startsWith(`${RECORD_SCOPE}/`)) continue;
		if (info?.kind !== "grant") continue;
		const id = key.slice(RECORD_SCOPE.length + 1);
		if (!RECORD_ID_PATTERN.test(id)) continue;
		const record = await credentials.readRecord(info.key);
		const payload = record?.kind === "grant" ? record.payload : undefined;
		if (payload === null || typeof payload !== "object") continue;
		if (typeof payload.label !== "string" || typeof payload.apiKey !== "string") continue;
		entries.push({
			id,
			label: payload.label,
			apiKey: payload.apiKey,
			createdAt: typeof payload.createdAt === "string" ? payload.createdAt : null
		});
	}
	entries.sort((left, right) => {
		const byTime = (left.createdAt ?? "").localeCompare(right.createdAt ?? "");
		return byTime !== 0 ? byTime : left.label.localeCompare(right.label);
	});
	return entries;
}

/** The browser-facing state: masked entries plus which one is in effect. */
export async function buildStatus(credentials, ref) {
	const entries = await readEntries(credentials);
	const resolved = await credentials.resolve(ref);
	const info = await credentials.describe(ref);
	const currentValue = typeof resolved?.value === "string" && resolved.value.length > 0 ? resolved.value : null;
	let current = null;
	if (currentValue !== null) {
		const match = entries.find((entry) => entry.apiKey === currentValue);
		current = match
			? { kind: "entry", id: match.id, hint: maskKey(currentValue) }
			: { kind: "external", hint: maskKey(currentValue) };
	}
	return {
		ref,
		entries: entries.map((entry) => ({
			id: entry.id,
			label: entry.label,
			hint: maskKey(entry.apiKey),
			createdAt: entry.createdAt,
			active: current !== null && current.kind === "entry" && current.id === entry.id
		})),
		current,
		configured: info?.configured === true,
		writable: info?.writable === true,
		source: typeof resolved?.source === "string" ? resolved.source : null
	};
}

async function writeEntry(credentials, entry) {
	await credentials.modifyRecord(recordKeyOf(entry.id), () => ({
		kind: "grant",
		payload: { label: entry.label, apiKey: entry.apiKey, createdAt: entry.createdAt }
	}));
}

function assertUniqueKey(entries, apiKey) {
	const clash = entries.find((entry) => entry.apiKey === apiKey);
	if (clash !== undefined) {
		throw new KeySwitchError("duplicate-key", `这把 API Key 已经保存为「${clash.label}」了。`);
	}
}

/**
 * The RPC method table for one credential reference.
 * @param {{credentials:object, ref:string, logger?:object, randomId?:()=>string, now?:()=>Date}} options - dependencies.
 * @returns {(method:string, payload:unknown) => Promise<object>} dispatcher.
 */
export function createQwenKeyHandler(options) {
	const { credentials, ref } = options;
	const randomId = options.randomId ?? randomUUID;
	const now = options.now ?? (() => new Date());
	const logger = options.logger ?? null;
	let queue = Promise.resolve();

	const serialize = (operation) => {
		const run = queue.then(operation, operation);
		queue = run.then(() => undefined, () => undefined);
		return run;
	};

	async function activeValue() {
		const resolved = await credentials.resolve(ref);
		return typeof resolved?.value === "string" && resolved.value.length > 0 ? resolved.value : null;
	}

	async function handle(method, payload) {
		try {
			const args = payload !== null && typeof payload === "object" ? payload : {};
			switch (method) {
				case "keys.status":
					return { ok: true, value: await buildStatus(credentials, ref) };
				case "keys.save":
					return { ok: true, value: await serialize(() => save(args)) };
				case "keys.rename":
					return { ok: true, value: await serialize(() => rename(args)) };
				case "keys.activate":
					return { ok: true, value: await serialize(() => activate(args)) };
				case "keys.remove":
					return { ok: true, value: await serialize(() => remove(args)) };
				case "keys.capture":
					return { ok: true, value: await serialize(() => capture(args)) };
				default:
					throw new KeySwitchError("unknown-method", "不支持的操作。");
			}
		} catch (error) {
			if (error instanceof KeySwitchError) {
				return { ok: false, error: { code: error.code, message: error.message, details: {} } };
			}
			logger?.warn?.(`dsh-qwen-metadata: key method ${method} failed: ${String(error?.message ?? error)}`);
			return { ok: false, error: { code: "internal", message: "操作失败，请查看 DSH 日志后重试。", details: {} } };
		}
	}

	async function save(args) {
		const entries = await readEntries(credentials);
		const label = normalizeLabel(args.label);
		const apiKey = normalizeKey(args.key);
		assertUniqueKey(entries, apiKey);
		if (entries.length >= MAX_ENTRIES) {
			throw new KeySwitchError("too-many-entries", `最多保存 ${String(MAX_ENTRIES)} 把 API Key，请先删除不再使用的。`);
		}
		await writeEntry(credentials, {
			id: newRecordId(randomId),
			label,
			apiKey,
			createdAt: now().toISOString()
		});
		if (args.activate === true) {
			const active = await activeValue();
			if (active !== apiKey) await credentials.set(ref, apiKey);
		}
		return buildStatus(credentials, ref);
	}

	async function rename(args) {
		const id = String(args.id ?? "");
		const entries = await readEntries(credentials);
		const entry = entries.find((item) => item.id === id);
		if (entry === undefined) throw new KeySwitchError("unknown-entry", "要修改名称的 API Key 不存在。");
		const label = normalizeLabel(args.label);
		await writeEntry(credentials, {
			id,
			label,
			apiKey: entry.apiKey,
			createdAt: entry.createdAt ?? now().toISOString()
		});
		return buildStatus(credentials, ref);
	}

	async function activate(args) {
		const id = String(args.id ?? "");
		const entries = await readEntries(credentials);
		const entry = entries.find((item) => item.id === id);
		if (entry === undefined) throw new KeySwitchError("unknown-entry", "要切换的 API Key 不存在。");
		if (await activeValue() !== entry.apiKey) await credentials.set(ref, entry.apiKey);
		return buildStatus(credentials, ref);
	}

	async function remove(args) {
		const id = String(args.id ?? "");
		const entries = await readEntries(credentials);
		const entry = entries.find((item) => item.id === id);
		if (entry === undefined) throw new KeySwitchError("unknown-entry", "要删除的 API Key 不存在。");
		if (await activeValue() === entry.apiKey) {
			throw new KeySwitchError("entry-in-use", "这把 API Key 正在使用中，请先切换到其他 Key 再删除。");
		}
		await credentials.deleteRecord(recordKeyOf(id));
		return buildStatus(credentials, ref);
	}

	async function capture(args) {
		const value = await activeValue();
		if (value === null) throw new KeySwitchError("no-current-key", "当前没有生效的 API Key 可以收录。");
		const entries = await readEntries(credentials);
		if (entries.some((entry) => entry.apiKey === value)) {
			throw new KeySwitchError("already-listed", "当前生效的 API Key 已经在列表里了。");
		}
		if (entries.length >= MAX_ENTRIES) {
			throw new KeySwitchError("too-many-entries", `最多保存 ${String(MAX_ENTRIES)} 把 API Key，请先删除不再使用的。`);
		}
		const label = normalizeLabel(
			typeof args.label === "string" && args.label.trim().length > 0
				? args.label
				: `外部设置的 Key ${maskKey(value)}`
		);
		await writeEntry(credentials, {
			id: newRecordId(randomId),
			label,
			apiKey: value,
			createdAt: now().toISOString()
		});
		return buildStatus(credentials, ref);
	}

	return handle;
}

/** Fetch handler in the Connection client-request / server-response envelope. */
export function createKeyFetchHandler(options) {
	const { handle, logger } = options;
	const reply = (rpcId, result) => {
		const value = result?.ok === false
			? { ...result, error: { ...result.error, details: result.error?.details ?? {} } }
			: result;
		return Response.json({ type: "server-response", rpcId, result: value });
	};
	return async function fetchHandler(request) {
		if (request.method !== "POST") return new Response("method not allowed", { status: 405 });
		const contentType = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
		if (contentType !== "application/json") return new Response("content type must be application/json", { status: 415 });
		let body;
		try {
			body = await request.json();
		} catch {
			return new Response("body is not JSON", { status: 400 });
		}
		const rpcId = typeof body?.rpcId === "string" ? body.rpcId : "invalid-request";
		const call = body?.payload;
		const valid = body?.type === "client-request"
			&& typeof body?.rpcId === "string"
			&& body?.method === KEY_RPC_ENDPOINT
			&& call !== null && typeof call === "object"
			&& typeof call.method === "string"
			&& Object.hasOwn(call, "payload");
		if (!valid) {
			return reply(rpcId, { ok: false, error: { code: "bad-request", message: "请求格式不正确。", details: {} } });
		}
		try {
			return reply(rpcId, await handle(call.method, call.payload));
		} catch (error) {
			logger?.warn?.(`dsh-qwen-metadata: key RPC ${call.method} failed: ${String(error?.message ?? error)}`);
			return reply(rpcId, { ok: false, error: { code: "internal", message: "操作失败，请查看 DSH 日志后重试。", details: {} } });
		}
	};
}

/**
 * Register the key-switch RPC route when the Web connection and credentials services
 * exist. A headless composition without them simply loses the settings page, not
 * the metadata fallback.
 * @param ctx - plugin context.
 * @param config - plugin row config.
 * @param logger - logger.
 */
export function installQwenKeyRoutes(ctx, config, logger) {
	const configured = config?.apiKeyRef;
	let ref = DEFAULT_KEY_REF;
	if (configured !== undefined && configured !== null) {
		if (typeof configured !== "string" || !REF_PATTERN.test(configured)) {
			logger?.warn?.(`dsh-qwen-metadata: config.apiKeyRef ${JSON.stringify(configured)} is not a valid credential reference; key switching is off`);
			return;
		}
		ref = configured;
	}
	if (typeof ctx?.inject !== "function") return;
	ctx.inject(["connection", "credentials"], (scoped) => {
		const connection = scoped.connection;
		const credentials = scoped.credentials;
		if (connection === undefined || typeof connection.fetch?.register !== "function") return;
		if (credentials === undefined || typeof credentials.resolve !== "function") return;
		const handle = createQwenKeyHandler({ credentials, ref, logger });
		const fetchHandler = createKeyFetchHandler({ handle, logger });
		const register = (isRetry) => {
			try {
				connection.fetch.register({
					path: KEY_RPC_PATH,
					methods: ["POST"],
					requestBody: "buffered",
					fetch: (request) => fetchHandler(request)
				});
				logger?.info?.(`dsh-qwen-metadata: key switching page route ${KEY_RPC_PATH} -> ${ref}`);
				return true;
			} catch (error) {
				const message = String(error?.message ?? error);
				if (!isRetry && message.includes("already registered")) {
					const timer = setTimeout(() => { register(true); }, 0);
					timer.unref?.();
					return false;
				}
				logger?.warn?.(`dsh-qwen-metadata: cannot register ${KEY_RPC_PATH}: ${message}`);
				return false;
			}
		};
		register(false);
	});
}
