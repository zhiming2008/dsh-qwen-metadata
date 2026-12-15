// Build the pinned Qianwen catalog this bundle ships.
//
//   node scripts/build-catalog.mjs [qianwenai_models.json] [catalog/qianwen-platform.json] [cordis.patch.yml]
//
// Input is the platform dump produced by `python qwen_models.py --out qianwenai_models.json`.
// This script prunes and reshapes only: every number it keeps is verbatim from the
// platform's own listing. It also regenerates the bundle patch, so the preset
// Qianwen provider below the metadata row always lists the same catalog.
import { readFileSync, writeFileSync } from "node:fs";

const SOURCE = process.argv[2] ?? "qianwenai_models.json";
const OUT = process.argv[3] ?? "catalog/qianwen-platform.json";
const PATCH = process.argv[4] ?? "cordis.patch.yml";

const REASONING_CODES = ["Reasoning", "Multimodal-Omni", "Realtime-Omni"];
const NO_EFFORT_TASK = /speech-synthesis|speech-recognition|speech-interaction|text-embedding|reranking|text-to-image|image-to-image|image-editing|video-generation/i;
// Rows that exist only to be called by a named service are not chat endpoints even when
// their output is text (`fun-asr` is text-out). DSH models text conversations only.
const SERVICE_ONLY = new Set(["asr", "tts", "realtime_asr", "realtime_tts", "rerank", "embedding", "realtime_audio", "realtime_translation"]);
// Capability codes that mean the model takes pixels. The platform's TaskTypeV2 list is
// often narrower than this: DeepSeek-V4.1-Flash-1017 declares only
// `text-and-code/general-text-and-code` there, while its capability codes carry `VU` and
// its own description says "原生多模态视觉理解" — reading TaskTypeV2 alone loses vision.
const VISUAL_CODES = new Set(["VU", "Multimodal-Omni", "Realtime-Omni"]);
const VISUAL_TASKS = /image-understanding|video-understanding|multimodal-processing/i;

function isReasoning(item) {
	const codes = Array.isArray(item.capability_codes) ? item.capability_codes : [];
	if (!codes.some((code) => REASONING_CODES.includes(code))) return false;
	if (codes.includes("Multimodal-Omni") || codes.includes("Realtime-Omni")) return true;
	const tasks = Array.isArray(item.task_types) ? item.task_types : [];
	return !tasks.some((task) => NO_EFFORT_TASK.test(task));
}

function takesImages(item, input) {
	if (input.includes("image") || input.includes("video")) return true;
	const capabilities = Array.isArray(item.capabilities) ? item.capabilities : [];
	if (capabilities.includes("image_understanding") || capabilities.includes("video_understanding") || capabilities.includes("omni")) return true;
	const codes = Array.isArray(item.capability_codes) ? item.capability_codes : [];
	if (codes.some((code) => VISUAL_CODES.has(code))) return true;
	const tasks = Array.isArray(item.task_types) ? item.task_types : [];
	return tasks.some((task) => VISUAL_TASKS.test(task));
}

const raw = JSON.parse(readFileSync(SOURCE, "utf8"));
const models = [];
const dropped = { offline: 0, nonText: 0, service: 0 };
let gainedImage = 0;

for (const series of raw.models ?? []) {
	for (const item of series.items ?? []) {
		if (item.offline === true || item.offline_at) {
			dropped.offline++;
			continue;
		}
		const output = Array.isArray(item.modality?.output) ? item.modality.output : [];
		const input = Array.isArray(item.modality?.input) ? item.modality.input : [];
		const capabilities = Array.isArray(item.capabilities) ? item.capabilities : [];
		if (!output.includes("text")) {
			dropped.nonText++;
			continue;
		}
		if (capabilities.some((capability) => SERVICE_ONLY.has(capability))) {
			dropped.service++;
			continue;
		}
		const sees = takesImages(item, input);
		if (sees && !input.includes("image") && !input.includes("video")) gainedImage++;
		models.push({
			id: String(item.id),
			name: typeof item.name === "string" && item.name.length > 0 ? item.name : String(item.id),
			provider: String(series.provider ?? "qwen"),
			input: sees ? ["text", "image"] : ["text"],
			reasoning: isReasoning(item),
			...(Number.isInteger(item.context_window) && item.context_window > 0 ? { contextWindow: item.context_window } : {}),
			...(Number.isInteger(item.max_output_tokens) && item.max_output_tokens > 0 ? { maxTokens: item.max_output_tokens } : {}),
			...(item.status === "apply" ? { needApply: true } : {})
		});
	}
}

models.sort((left, right) => left.id.localeCompare(right.id));
const doc = {
	schema: "dsh-qwen-metadata-catalog/1",
	source: {
		platform: "千问AI平台 AI模型市场 (Qianwen developer platform model marketplace)",
		api: raw.source?.api ?? null,
		actions: raw.source?.actions ?? ["ListModelSeries"],
		auth: "none (public model-listing endpoint)",
		fetchedAt: raw.source?.fetched_at ?? null,
		note: "Rows are verbatim from the platform listing. Vision is the union of the row's input modalities and its capability codes, because TaskTypeV2 alone omits pixels on models that do take them."
	},
	count: models.length,
	models
};
writeFileSync(OUT, `${JSON.stringify(doc, null, "\t")}\n`, "utf8");
console.log(`built ${OUT}: ${models.length} chat rows (dropped ${dropped.offline} offline, ${dropped.nonText} non-text, ${dropped.service} service-only; ${gainedImage} rows gained image input from capability codes)`);

/*
 * The preset route. A provider row is DSH's own way for a bundle to add a route:
 * the Models page lists it as a recognized provider card (delete is not offered),
 * the key is stored under `apiKeyEnv`, and the endpoint/protocol/models are preset.
 * The model list is materialized here so the route is serviceable even before the
 * metadata hook runs; it is the same catalog the metadata hook reads.
 */
const lines = [
	"# Generated by scripts/build-catalog.mjs from catalog/qianwen-platform.json.",
	"# Re-run that script after refreshing the platform listing; do not edit the model list by hand.",
	"- insert:",
	"    - id: dsh-qwen-metadata",
	"      name: dsh-qwen-metadata",
	"    - id: llm-pi-ai-qwen",
	"      name: '@deepseek-ai/dsh-llm-pi-ai/provider'",
	"      config:",
	"        provider: qwen",
	`        displayName: ${JSON.stringify("千问（按量付费）")}`,
	"        apiKeyEnv: QWEN_API_KEY",
	"        api: openai-completions",
	"        baseURL: https://maas.qianwenaiapi.com/compatible-mode/v1",
	"        compat:",
	"          supportsDeveloperRole: false",
	"          supportsReasoningEffort: true",
	"        models:"
];
for (const row of models) {
	lines.push(`          - id: ${JSON.stringify(row.id)}`);
	lines.push(`            name: ${JSON.stringify(row.name)}`);
	if (Number.isInteger(row.contextWindow) && row.contextWindow > 0) lines.push(`            contextWindow: ${String(row.contextWindow)}`);
	if (Number.isInteger(row.maxTokens) && row.maxTokens > 0) lines.push(`            maxTokens: ${String(row.maxTokens)}`);
	if (Array.isArray(row.input) && row.input.length > 0) lines.push(`            input: [${row.input.map((modality) => JSON.stringify(modality)).join(", ")}]`);
	if (row.reasoning) {
		lines.push("            reasoningEfforts:");
		lines.push('              off: "none"');
		lines.push('              low: "low"');
		lines.push('              medium: "medium"');
		lines.push('              high: "high"');
	}
}
writeFileSync(PATCH, `${lines.join("\n")}\n`, "utf8");
console.log(`built ${PATCH}: preset route qwen with ${models.length} models`);
