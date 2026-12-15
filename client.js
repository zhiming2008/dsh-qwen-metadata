/**
 * dsh-qwen-metadata — browser half.
 *
 * Adds a Settings page with the saved Qianwen API keys and a one-click switch. The
 * Host half owns the credential records and writes the chosen key into the provider
 * route's reference (`QWEN_API_KEY`); the plaintext key never returns to the browser.
 */
window.__ModuleLoader__.load({
	id: 'dsh-qwen-metadata',
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;

		const React = require('react');
		const h = React.createElement;

		const PLUGIN_ID = 'dsh-qwen-metadata';
		const LOCALE_NS = 'dsh-qwen-metadata';
		const PAGE_ID = 'qwen-accounts';
		const PAGE_ORDER = 60;
		const RPC_CHANNEL = '/api';
		const RPC_ENDPOINT = 'qwen-metadata-keys';
		const PLATFORM_URL = 'https://platform.qianwenai.com/';

		const LABEL_MAX = 64;
		const KEY_MIN = 8;
		const KEY_MAX = 512;

		const ZH = Object.freeze({
			'page.title': '千问账号',
			'page.heading': '千问账号（API Key 切换）',
			'page.lede': '保存多个千问 API Key，点一下切换当前生效的那把。下一次模型请求即生效，无需重启。',
			'current.title': '当前生效',
			'current.none': '还没有配置千问 API Key。',
			'current.noneHint': '在下面新增一把并勾选「保存后立即启用」。',
			'current.entry': '来自本列表',
			'current.external': '外部设置',
			'current.capture': '收录到列表',
			'current.willApply': '切换对下一次模型请求生效。',
			'list.title': '已保存的 Key',
			'list.empty': '还没有保存任何 Key。',
			'list.count': '共 {count} 把',
			'list.active': '使用中',
			'list.use': '使用',
			'list.edit': '编辑',
			'list.delete': '删除',
			'list.confirmDelete': '确认删除',
			'list.cancel': '取消',
			'list.save': '保存',
			'list.useLabel': '使用「{label}」',
			'list.editLabel': '编辑「{label}」',
			'list.deleteLabel': '删除「{label}」',
			'form.createTitle': '新增 Key',
			'form.label': '名称',
			'form.labelPlaceholder': '例如：个人、工作',
			'form.key': 'API Key',
			'form.keyPlaceholder': 'sk-…',
			'form.activate': '保存后立即启用',
			'form.submit': '保存',
			'status.loading': '正在读取…',
			'status.saving': '保存中…',
			'status.activating': '切换中…',
			'status.deleting': '删除中…',
			'status.capturing': '收录中…',
			'status.activated': '已切换到「{label}」，下一次请求生效。',
			'status.saved': '已保存「{label}」。',
			'status.renamed': '已把名称改为「{label}」。',
			'status.removed': '已删除「{label}」。',
			'status.captured': '已收录当前生效的 Key。',
			'preset.title': '千问（按量付费）',
			'preset.lede': '端点和模型已预填，填写千问开发者平台的 API Key 即可使用。',
			'preset.getKey': '前往千问开发者平台获取 API Key',
			'preset.loading': '正在检查 API Key…',
			'preset.configured': '已配置 API Key',
			'preset.notConfigured': '尚未配置',
			'preset.key': 'API Key',
			'preset.keyPlaceholder': '粘贴 API Key',
			'preset.save': '保存并启用',
			'preset.saving': '保存中…',
			'preset.saved': 'API Key 已保存，可以直接选择模型。',
			'preset.accountsHint': '多个账号可在左侧「千问账号」中管理。',
			'preset.defaultLabel': '默认账号',
			'preset.errorRequired': '请填写 API Key。',
			'preset.errorLoad': '读取 API Key 状态失败：{detail}',
			'error.load': '读取失败：{detail}',
			'error.retry': '重试',
			'error.labelRequired': '请先填写名称。',
			'error.labelTooLong': '名称最多 {max} 个字符。',
			'error.keyRequired': '请填写 API Key。',
			'error.invalidLabel': '名称格式不正确。',
			'error.invalidKey': 'API Key 需要 8–512 个可见字符，且不能有空格。',
			'error.unknownEntry': '要操作的 Key 不存在，请刷新后重试。',
			'error.invalidRecordId': '记录标识不合法，请刷新后重试。',
			'error.entryInUse': '这把 Key 正在使用中，请先切换到其他 Key 再删除。',
			'error.tooManyEntries': '最多保存 50 把 Key，请先删除不再使用的。',
			'error.duplicateKey': '这把 API Key 已经保存过了。',
			'error.noCurrentKey': '当前没有生效的 API Key 可以收录。',
			'error.alreadyListed': '当前生效的 API Key 已经在列表里了。',
			'error.storeUnreadable': '凭据库有无法解析的记录，请检查 .credentials.yaml。',
			'error.internal': '操作失败，请查看 DSH 日志后重试。',
			'readonly.hint': '当前凭据库不可写，本页只能查看。',
			'hint.storage': 'Key 保存在本机凭据库，界面只显示掩码；明文不会回到浏览器。'
		});

		const EN = Object.freeze({
			'page.title': 'Qianwen accounts',
			'page.heading': 'Qianwen accounts (API key switch)',
			'page.lede': 'Save several Qianwen API keys and switch the active one with one click. The next model request uses it — no restart.',
			'current.title': 'Active key',
			'current.none': 'No Qianwen API key yet.',
			'current.noneHint': 'Add one below and tick “activate after saving”.',
			'current.entry': 'From this list',
			'current.external': 'Set elsewhere',
			'current.capture': 'Capture into list',
			'current.willApply': 'Switching applies to the next model request.',
			'list.title': 'Saved keys',
			'list.empty': 'No key saved yet.',
			'list.count': '{count} saved',
			'list.active': 'In use',
			'list.use': 'Use',
			'list.edit': 'Edit',
			'list.delete': 'Delete',
			'list.confirmDelete': 'Confirm delete',
			'list.cancel': 'Cancel',
			'list.save': 'Save',
			'list.useLabel': 'Use “{label}”',
			'list.editLabel': 'Edit “{label}”',
			'list.deleteLabel': 'Delete “{label}”',
			'form.createTitle': 'Add a key',
			'form.label': 'Name',
			'form.labelPlaceholder': 'For example: personal, work',
			'form.key': 'API Key',
			'form.keyPlaceholder': 'sk-…',
			'form.activate': 'Activate after saving',
			'form.submit': 'Save',
			'status.loading': 'Loading…',
			'status.saving': 'Saving…',
			'status.activating': 'Switching…',
			'status.deleting': 'Deleting…',
			'status.capturing': 'Capturing…',
			'status.activated': 'Switched to “{label}”. It applies to the next request.',
			'status.saved': 'Saved “{label}”.',
			'status.renamed': 'Renamed to “{label}”.',
			'status.removed': 'Deleted “{label}”.',
			'status.captured': 'The active key was captured into the list.',
			'preset.title': 'Qianwen (pay-as-you-go)',
			'preset.lede': 'The endpoint and models are preconfigured. Enter your Qianwen developer platform API key to use them.',
			'preset.getKey': 'Get an API key from the Qianwen developer platform',
			'preset.loading': 'Checking the API key…',
			'preset.configured': 'API key configured',
			'preset.notConfigured': 'Not configured',
			'preset.key': 'API Key',
			'preset.keyPlaceholder': 'Paste API key',
			'preset.save': 'Save and enable',
			'preset.saving': 'Saving…',
			'preset.saved': 'API key saved. You can select a model now.',
			'preset.accountsHint': 'Manage multiple accounts from “Qianwen accounts” in the left navigation.',
			'preset.defaultLabel': 'Default account',
			'preset.errorRequired': 'Enter the API key.',
			'preset.errorLoad': 'Could not load the API key state: {detail}',
			'error.load': 'Could not load keys: {detail}',
			'error.retry': 'Retry',
			'error.labelRequired': 'Enter a name first.',
			'error.labelTooLong': 'Names are limited to {max} characters.',
			'error.keyRequired': 'Enter the API key.',
			'error.invalidLabel': 'That name is not valid.',
			'error.invalidKey': 'An API key needs 8–512 visible characters and no spaces.',
			'error.unknownEntry': 'That key no longer exists. Refresh and try again.',
			'error.invalidRecordId': 'That record id is not valid. Refresh and try again.',
			'error.entryInUse': 'This key is in use. Switch to another key before deleting it.',
			'error.tooManyEntries': 'At most 50 keys can be saved. Delete one you no longer use.',
			'error.duplicateKey': 'This API key is already saved.',
			'error.noCurrentKey': 'There is no active API key to capture.',
			'error.alreadyListed': 'The active API key is already in the list.',
			'error.storeUnreadable': 'The credential store holds a record that cannot be parsed; check .credentials.yaml.',
			'error.internal': 'The operation failed. Check the DSH log and try again.',
			'readonly.hint': 'The credential store is read-only here; this page can only be viewed.',
			'hint.storage': 'Keys live in the local credential store and are shown masked; plaintext never returns to the browser.'
		});

		const CSS = `
.qwm { display:flex; flex-direction:column; gap:16px; color:var(--dsw-alias-label-primary,#1f2328); font-size:14px; line-height:1.55; }
.qwm * { box-sizing:border-box; }
.qwm__head { display:flex; flex-direction:column; gap:6px; }
.qwm__title { margin:0; font-size:18px; line-height:26px; font-weight:600; }
.qwm__lede { margin:0; color:var(--dsw-alias-label-tertiary,#81858c); font-size:13px; }
.qwm__card { border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1)); border-radius:10px; background:var(--dsw-alias-bg-layer-1,rgba(0,0,0,.02)); padding:14px 16px; display:flex; flex-direction:column; gap:10px; }
.qwm__rowHead { display:flex; align-items:baseline; gap:8px; flex-wrap:wrap; }
.qwm__rowLabel { font-size:13px; font-weight:600; }
.qwm__muted { color:var(--dsw-alias-label-tertiary,#81858c); }
.qwm__hint { font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:13px; color:var(--dsw-alias-label-secondary,#61666b); }
.qwm__badge { display:inline-flex; align-items:center; gap:4px; padding:1px 7px; border-radius:999px; font-size:12px; font-weight:500; white-space:nowrap; }
.qwm__badge--active { color:var(--dsw-alias-state-success-primary,#16794c); background:var(--dsw-alias-state-success-tertiary,rgba(22,121,76,.12)); }
.qwm__badge--external { color:var(--dsw-alias-state-warn-primary,#9a6a00); background:var(--dsw-alias-state-warn-tertiary,rgba(154,106,0,.12)); }
.qwm__badge--count { color:var(--dsw-alias-label-tertiary,#81858c); background:var(--dsw-alias-bg-layer-3,rgba(0,0,0,.05)); }
.qwm__list { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:8px; }
.qwm__item { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 12px; border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1)); border-radius:9px; background:var(--dsw-alias-bg-base,transparent); }
.qwm__item--active { border-color:var(--dsw-alias-brand-primary,#4d6bfe); }
.qwm__itemMain { display:flex; flex-direction:column; gap:2px; min-width:0; }
.qwm__itemName { display:flex; align-items:center; gap:8px; min-width:0; }
.qwm__itemName strong { font-weight:600; font-size:13px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.qwm__itemActions { display:flex; align-items:center; gap:6px; flex-shrink:0; }
.qwm button { font:inherit; cursor:pointer; }
.qwm button:disabled { cursor:not-allowed; opacity:.55; }
.qwm__btn { display:inline-flex; align-items:center; gap:5px; padding:5px 11px; border-radius:8px; border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12)); background:var(--dsw-alias-bg-base,transparent); color:var(--dsw-alias-label-primary,#1f2328); font-size:13px; line-height:20px; }
.qwm__btn:hover:not(:disabled) { background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05)); }
.qwm__btn--primary { border-color:transparent; background:var(--dsw-alias-button-primary-fill,#0f1115); color:var(--dsw-alias-label-primary-foreground,#fff); }
.qwm__btn--primary:hover:not(:disabled) { background:var(--dsw-alias-button-primary-hover,#2b2f36); }
.qwm__btn--danger { color:var(--dsw-alias-label-error,#c62f2f); border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.12)); }
.qwm__link { padding:4px 6px; border:0; border-radius:6px; background:none; color:var(--dsw-alias-link,#4d6bfe); font-size:13px; }
.qwm__form { display:flex; flex-direction:column; gap:12px; }
.qwm__field { display:flex; flex-direction:column; gap:5px; }
.qwm__field > span { font-size:12px; font-weight:500; color:var(--dsw-alias-label-secondary,#61666b); }
.qwm__input { width:100%; padding:7px 10px; border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12)); border-radius:8px; background:var(--dsw-alias-bg-base,#fff); color:var(--dsw-alias-label-primary,#1f2328); font:inherit; font-size:13px; }
.qwm__input--mono { font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; }
.qwm__checkbox { display:flex; align-items:center; gap:7px; font-size:13px; color:var(--dsw-alias-label-secondary,#61666b); }
.qwm__formActions { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.qwm__notice { margin:0; padding:9px 12px; border-radius:8px; font-size:13px; }
.qwm__notice--ok { color:var(--dsw-alias-state-success-primary,#16794c); background:var(--dsw-alias-state-success-tertiary,rgba(22,121,76,.1)); }
.qwm__notice--error { color:var(--dsw-alias-label-error,#c62f2f); background:var(--dsw-alias-interactive-bg-hover-danger,rgba(198,47,47,.08)); }
.qwm__footnote { margin:0; font-size:12px; color:var(--dsw-alias-label-tertiary,#81858c); }
.qwm__placeholder { padding:14px 0; }
`;

		function installStyles() {
			const element = document.createElement('style');
			element.dataset.dshQwenMetadata = '';
			element.textContent = CSS;
			document.head.appendChild(element);
			return () => element.remove();
		}

		function validateKeyText(value) {
			const key = typeof value === 'string' ? value.trim() : '';
			if (key.length < KEY_MIN || key.length > KEY_MAX) return { ok: false, reason: 'length' };
			if (!/^[\x21-\x7e]+$/.test(key)) return { ok: false, reason: 'charset' };
			return { ok: true, key };
		}

		function fill(text, vars) {
			let out = text;
			for (const [name, value] of Object.entries(vars)) out = out.split(`{${name}}`).join(String(value));
			return out;
		}

		const ERROR_KEYS = Object.freeze({
			'invalid-label': 'error.invalidLabel',
			'invalid-key': 'error.invalidKey',
			'unknown-entry': 'error.unknownEntry',
			'invalid-record-id': 'error.invalidRecordId',
			'entry-in-use': 'error.entryInUse',
			'too-many-entries': 'error.tooManyEntries',
			'duplicate-key': 'error.duplicateKey',
			'no-current-key': 'error.noCurrentKey',
			'already-listed': 'error.alreadyListed',
			'store-unreadable': 'error.storeUnreadable',
			internal: 'error.internal'
		});

		exports.name = PLUGIN_ID;
		exports.inject = ['slots', 'connection', 'locale'];

		exports.apply = function apply(ctx) {
			const t = typeof ctx.locale?.bind === 'function' ? ctx.locale.bind(LOCALE_NS) : (key) => key;
			const errorText = (caught) => {
				const key = ERROR_KEYS[caught?.code];
				return key !== undefined ? t(key) : caught?.message ?? String(caught);
			};
			const rpc = async (method, payload, signal) => {
				const result = await ctx.connection.rpc.call(RPC_CHANNEL, RPC_ENDPOINT, { method, payload }, signal);
				if (result?.ok === true) return result.value;
				if (result?.ok === false) {
					const error = new Error(result.error?.message ?? '请求失败。');
					error.code = typeof result.error?.code === 'string' ? result.error.code : 'internal';
					throw error;
				}
				throw new Error('无法识别的响应。');
			};
			const getLocaleId = () => {
				try {
					return ctx.locale?.getLocale?.()?.active ?? '';
				} catch {
					return '';
				}
			};
			const subscribeLocale = (listener) => {
				try {
					const off = typeof ctx.on === 'function' ? ctx.on('locale/change', listener) : undefined;
					return typeof off === 'function' ? off : () => {};
				} catch {
					return () => {};
				}
			};

			function KeyPanel() {
				React.useSyncExternalStore(subscribeLocale, getLocaleId, getLocaleId);
				const [phase, setPhase] = React.useState('loading');
				const [status, setStatus] = React.useState(null);
				const [loadError, setLoadError] = React.useState(null);
				const [busy, setBusy] = React.useState(null);
				const [notice, setNotice] = React.useState(null);
				const [form, setForm] = React.useState({ label: '', key: '', activate: true });
				const [confirmingId, setConfirmingId] = React.useState(null);
				const [renamingId, setRenamingId] = React.useState(null);
				const [renameLabel, setRenameLabel] = React.useState('');
				const mounted = React.useRef(true);
				const headingId = React.useId();
				const labelId = React.useId();
				const keyId = React.useId();
				const activateId = React.useId();

				React.useEffect(() => {
					mounted.current = true;
					const abort = new AbortController();
					void (async () => {
						try {
							const value = await rpc('keys.status', {}, abort.signal);
							if (mounted.current && !abort.signal.aborted) {
								setStatus(value);
								setPhase('ready');
							}
						} catch (error) {
							if (mounted.current && !abort.signal.aborted) {
								setLoadError(error);
								setPhase('error');
							}
						}
					})();
					return () => {
						mounted.current = false;
						abort.abort();
					};
				}, []);

				const reload = React.useCallback(async () => {
					setPhase('loading');
					setLoadError(null);
					try {
						const value = await rpc('keys.status', {});
						if (mounted.current) {
							setStatus(value);
							setPhase('ready');
						}
					} catch (error) {
						if (mounted.current) {
							setLoadError(error);
							setPhase('error');
						}
					}
				}, []);

				const run = React.useCallback(async (label, action, successText) => {
					setBusy(label);
					setNotice(null);
					try {
						const value = await action();
						if (!mounted.current) return undefined;
						setStatus(value);
						setPhase('ready');
						setNotice({ tone: 'ok', text: successText });
						return value;
					} catch (error) {
						if (mounted.current) setNotice({ tone: 'error', text: errorText(error) });
						return undefined;
					} finally {
						if (mounted.current) setBusy(null);
					}
				}, []);

				const entries = status?.entries ?? [];
				const current = status?.current ?? null;
				const writable = status?.writable !== false;
				const currentEntry = current !== null && current.kind === 'entry'
					? entries.find((entry) => entry.id === current.id)
					: undefined;

				const submit = (event) => {
					event.preventDefault();
					if (busy !== null || !writable) return;
					const label = form.label.trim();
					if (label.length === 0) {
						setNotice({ tone: 'error', text: t('error.labelRequired') });
						return;
					}
					if (label.length > LABEL_MAX) {
						setNotice({ tone: 'error', text: fill(t('error.labelTooLong'), { max: LABEL_MAX }) });
						return;
					}
					if (/[\u0000-\u001f\u007f]/.test(label)) {
						setNotice({ tone: 'error', text: t('error.invalidLabel') });
						return;
					}
					const keyText = form.key.trim();
					if (keyText.length === 0) {
						setNotice({ tone: 'error', text: t('error.keyRequired') });
						return;
					}
					const checked = validateKeyText(keyText);
					if (!checked.ok) {
						setNotice({ tone: 'error', text: t('error.invalidKey') });
						return;
					}
					void run('save', () => rpc('keys.save', { label, key: checked.key, activate: form.activate === true }), fill(t('status.saved'), { label })).then((value) => {
						if (value !== undefined && mounted.current) {
							setForm({ label: '', key: '', activate: true });
						}
					});
				};

				const activateEntry = (entry) => {
					if (busy !== null || !writable) return;
					void run('activate', () => rpc('keys.activate', { id: entry.id }), fill(t('status.activated'), { label: entry.label }));
				};

				const startRename = (entry) => {
					if (busy !== null || !writable) return;
					setConfirmingId(null);
					setRenamingId(entry.id);
					setRenameLabel(entry.label);
				};

				const cancelRename = () => {
					setRenamingId(null);
					setRenameLabel('');
				};

				const submitRename = (entry) => {
					if (busy !== null || !writable) return;
					const label = renameLabel.trim();
					if (label.length === 0) {
						setNotice({ tone: 'error', text: t('error.labelRequired') });
						return;
					}
					if (label.length > LABEL_MAX) {
						setNotice({ tone: 'error', text: fill(t('error.labelTooLong'), { max: LABEL_MAX }) });
						return;
					}
					if (/[\u0000-\u001f\u007f]/.test(label)) {
						setNotice({ tone: 'error', text: t('error.invalidLabel') });
						return;
					}
					void run('rename', () => rpc('keys.rename', { id: entry.id, label }), fill(t('status.renamed'), { label })).then((value) => {
						if (value !== undefined && mounted.current) {
							setRenamingId(null);
							setRenameLabel('');
						}
					});
				};

				const removeEntry = (entry) => {
					if (busy !== null || !writable || entry.active) return;
					if (confirmingId !== entry.id) {
						setConfirmingId(entry.id);
						return;
					}
					void run('delete', () => rpc('keys.remove', { id: entry.id }), fill(t('status.removed'), { label: entry.label })).then((value) => {
						if (value !== undefined && mounted.current) setConfirmingId(null);
					});
				};

				const capture = () => {
					if (busy !== null || !writable) return;
					void run('capture', () => rpc('keys.capture', {}), t('status.captured'));
				};

				let currentView;
				if (phase === 'loading') {
					currentView = h('p', { className: 'qwm__muted qwm__placeholder' }, t('status.loading'));
				} else if (phase === 'error') {
					currentView = h('div', { className: 'qwm__card' },
						h('p', { className: 'qwm__notice qwm__notice--error', role: 'alert' }, fill(t('error.load'), { detail: errorText(loadError) })),
						h('button', { type: 'button', className: 'qwm__btn', onClick: reload }, t('error.retry')));
				} else {
					currentView = h('div', { className: 'qwm__card' },
						h('div', { className: 'qwm__rowHead' },
							h('span', { className: 'qwm__rowLabel' }, t('current.title')),
							current === null ? null : h('span', { className: `qwm__badge ${current.kind === 'external' ? 'qwm__badge--external' : 'qwm__badge--active'}` }, current.kind === 'external' ? t('current.external') : t('current.entry'))),
						current === null
							? h(React.Fragment, null,
								h('p', { className: 'qwm__muted', style: { margin: 0 } }, t('current.none')),
								h('p', { className: 'qwm__footnote', style: { margin: 0 } }, t('current.noneHint')))
							: h(React.Fragment, null,
								h('p', { className: 'qwm__hint', style: { margin: 0 } }, current.hint),
								current.kind === 'entry'
									? h('p', { className: 'qwm__muted', style: { margin: 0 } }, currentEntry?.label ?? '')
									: h('div', { className: 'qwm__formActions' },
										h('button', { type: 'button', className: 'qwm__btn', disabled: busy !== null || !writable, onClick: capture }, busy === 'capture' ? t('status.capturing') : t('current.capture')))),
						h('p', { className: 'qwm__footnote', style: { margin: 0 } }, t('current.willApply')));
				}

				const list = entries.length === 0
					? h('p', { className: 'qwm__muted', style: { margin: 0 } }, t('list.empty'))
					: h('ul', { className: 'qwm__list' }, entries.map((entry) => {
						const confirming = confirmingId === entry.id;
						const renaming = renamingId === entry.id;
						return h('li', { key: entry.id, className: `qwm__item${entry.active ? ' qwm__item--active' : ''}` },
							h('div', { className: 'qwm__itemMain' },
								renaming
									? h('div', { className: 'qwm__itemName' },
										h('input', {
											className: 'qwm__input',
											style: { maxWidth: '320px' },
											type: 'text',
											value: renameLabel,
											maxLength: LABEL_MAX,
											'aria-label': t('form.label'),
											autoComplete: 'off',
											spellCheck: false,
											disabled: busy !== null,
											onChange: (event) => setRenameLabel(event.target.value),
											onKeyDown: (event) => {
												if (event.key === 'Enter') {
													event.preventDefault();
													submitRename(entry);
												} else if (event.key === 'Escape') {
													cancelRename();
												}
											}
										}),
										entry.active ? h('span', { className: 'qwm__badge qwm__badge--active' }, t('list.active')) : null)
									: h('div', { className: 'qwm__itemName' },
										h('strong', null, entry.label),
										entry.active ? h('span', { className: 'qwm__badge qwm__badge--active' }, t('list.active')) : null),
								h('span', { className: 'qwm__hint' }, entry.hint)),
							h('div', { className: 'qwm__itemActions' },
								renaming
									? h(React.Fragment, null,
										h('button', {
											type: 'button',
											className: 'qwm__btn',
											disabled: busy !== null,
											onClick: () => submitRename(entry)
										}, busy === 'rename' ? t('status.saving') : t('list.save')),
										h('button', { type: 'button', className: 'qwm__link', disabled: busy !== null, onClick: cancelRename }, t('list.cancel')))
									: null,
								renaming ? null : (entry.active
									? null
									: h('button', {
										type: 'button',
										className: 'qwm__btn',
										disabled: busy !== null || !writable,
										'aria-label': fill(t('list.useLabel'), { label: entry.label }),
										onClick: () => activateEntry(entry)
									}, busy === 'activate' ? t('status.activating') : t('list.use'))),
								renaming
									? null
									: h('button', {
										type: 'button',
										className: 'qwm__link',
										disabled: busy !== null || !writable,
										'aria-label': fill(t('list.editLabel'), { label: entry.label }),
										onClick: () => startRename(entry)
									}, t('list.edit')),
								h('button', {
									type: 'button',
									className: confirming ? 'qwm__btn qwm__btn--danger' : 'qwm__link',
									disabled: busy !== null || entry.active || !writable || renaming,
									'aria-label': fill(t('list.deleteLabel'), { label: entry.label }),
									onClick: () => removeEntry(entry)
								}, confirming ? t('list.confirmDelete') : t('list.delete')),
								confirming && !renaming
									? h('button', { type: 'button', className: 'qwm__link', onClick: () => setConfirmingId(null) }, t('list.cancel'))
									: null));
					}));

				return h('section', { className: 'qwm', 'aria-busy': busy === null ? 'false' : 'true', 'aria-labelledby': headingId },
					h('header', { className: 'qwm__head' },
						h('h2', { className: 'qwm__title', id: headingId }, t('page.heading')),
						h('p', { className: 'qwm__lede' }, t('page.lede'))),
					currentView,
					h('div', { className: 'qwm__card' },
						h('div', { className: 'qwm__rowHead' },
							h('span', { className: 'qwm__rowLabel' }, t('list.title')),
							h('span', { className: 'qwm__badge qwm__badge--count' }, fill(t('list.count'), { count: entries.length }))),
						list,
						writable ? null : h('p', { className: 'qwm__footnote', style: { margin: 0 } }, t('readonly.hint'))),
					h('form', { className: 'qwm__card qwm__form', onSubmit: submit },
						h('div', { className: 'qwm__rowHead' }, h('span', { className: 'qwm__rowLabel' }, t('form.createTitle'))),
						h('label', { className: 'qwm__field', htmlFor: labelId },
							h('span', null, t('form.label')),
							h('input', {
								id: labelId,
								className: 'qwm__input',
								type: 'text',
								value: form.label,
								maxLength: LABEL_MAX,
								placeholder: t('form.labelPlaceholder'),
								autoComplete: 'off',
								spellCheck: false,
								disabled: busy !== null || !writable,
								onChange: (event) => setForm((previous) => ({ ...previous, label: event.target.value }))
							})),
						h('label', { className: 'qwm__field', htmlFor: keyId },
							h('span', null, t('form.key')),
							h('input', {
								id: keyId,
								className: 'qwm__input qwm__input--mono',
								type: 'password',
								value: form.key,
								maxLength: KEY_MAX,
								placeholder: t('form.keyPlaceholder'),
								autoComplete: 'new-password',
								autoCapitalize: 'none',
								autoCorrect: 'off',
								spellCheck: false,
								disabled: busy !== null || !writable,
								onChange: (event) => setForm((previous) => ({ ...previous, key: event.target.value }))
							})),
						h('div', { className: 'qwm__checkbox' },
							h('input', {
								id: activateId,
								type: 'checkbox',
								checked: form.activate === true,
								disabled: busy !== null || !writable,
								onChange: (event) => setForm((previous) => ({ ...previous, activate: event.target.checked }))
							}),
							h('label', { htmlFor: activateId }, t('form.activate'))),
						h('div', { className: 'qwm__formActions' },
							h('button', { type: 'submit', className: 'qwm__btn qwm__btn--primary', disabled: busy !== null || !writable }, busy === 'save' ? t('status.saving') : t('form.submit')))),
					notice === null
						? null
						: h('p', {
							className: `qwm__notice qwm__notice--${notice.tone === 'ok' ? 'ok' : 'error'}`,
							role: notice.tone === 'ok' ? 'status' : 'alert'
						}, notice.text),
					h('p', { className: 'qwm__footnote' }, t('hint.storage')));
			}

			/**
			 * Prominent preset entry on the Models page: a new user who opens
			 * Settings → Models can enter the API key here instead of looking for
			 * Qianwen in the built-in "Third-party model provider" select.
			 */
			function PresetCard() {
				React.useSyncExternalStore(subscribeLocale, getLocaleId, getLocaleId);
				const [phase, setPhase] = React.useState('loading');
				const [status, setStatus] = React.useState(null);
				const [loadError, setLoadError] = React.useState(null);
				const [keyText, setKeyText] = React.useState('');
				const [busy, setBusy] = React.useState(false);
				const [notice, setNotice] = React.useState(null);
				const mounted = React.useRef(true);
				const inputId = React.useId();

				const load = React.useCallback(async (signal) => {
					setPhase('loading');
					setLoadError(null);
					try {
						const value = await rpc('keys.status', {}, signal);
						if (!mounted.current || signal?.aborted) return;
						setStatus(value);
						setPhase('ready');
					} catch (error) {
						if (!mounted.current || signal?.aborted) return;
						setLoadError(error);
						setPhase('error');
					}
				}, []);

				React.useEffect(() => {
					mounted.current = true;
					const abort = new AbortController();
					void load(abort.signal);
					return () => {
						mounted.current = false;
						abort.abort();
					};
				}, [load]);

				const submit = async (event) => {
					event.preventDefault();
					if (busy) return;
					const checked = validateKeyText(keyText);
					if (!checked.ok) {
						setNotice({
							tone: 'error',
							text: keyText.trim().length === 0 ? t('preset.errorRequired') : t('error.invalidKey')
						});
						return;
					}
					setBusy(true);
					setNotice(null);
					try {
						const value = await rpc('keys.save', {
							label: t('preset.defaultLabel'),
							key: checked.key,
							activate: true
						});
						if (!mounted.current) return;
						setStatus(value);
						setKeyText('');
						setNotice({ tone: 'ok', text: t('preset.saved') });
					} catch (error) {
						if (mounted.current) setNotice({ tone: 'error', text: errorText(error) });
					} finally {
						if (mounted.current) setBusy(false);
					}
				};

				const configured = phase === 'ready' && status?.current !== null && status?.current !== undefined;
				const writable = status?.writable !== false;

				return h('section', { className: 'qwm' },
					h('div', { className: 'qwm__card' },
						h('div', { className: 'qwm__rowHead' },
							h('span', { className: 'qwm__rowLabel', style: { fontSize: '14px' } }, t('preset.title')),
							phase === 'ready'
								? h('span', {
									className: `qwm__badge ${configured ? 'qwm__badge--active' : 'qwm__badge--external'}`
								}, configured ? t('preset.configured') : t('preset.notConfigured'))
								: null),
						h('p', { className: 'qwm__footnote', style: { margin: 0 } }, t('preset.lede')),
						phase === 'loading'
							? h('p', { className: 'qwm__muted', style: { margin: 0 } }, t('preset.loading'))
							: null,
						phase === 'error'
							? h(React.Fragment, null,
								h('p', { className: 'qwm__notice qwm__notice--error', role: 'alert' },
									fill(t('preset.errorLoad'), { detail: errorText(loadError) })),
								h('div', { className: 'qwm__formActions' },
									h('button', {
										type: 'button',
										className: 'qwm__btn',
										onClick: () => { void load(); }
									}, t('error.retry'))))
							: null,
						phase === 'ready' && configured
							? h('p', { className: 'qwm__hint', style: { margin: 0 } }, status.current.hint)
							: null,
						phase === 'ready' && !configured
							? h('form', { className: 'qwm__form', onSubmit: submit },
								h('label', { className: 'qwm__field', htmlFor: inputId },
									h('span', null, t('preset.key')),
									h('input', {
										id: inputId,
										className: 'qwm__input qwm__input--mono',
										type: 'password',
										value: keyText,
										maxLength: KEY_MAX,
										placeholder: t('preset.keyPlaceholder'),
										autoComplete: 'new-password',
										autoCapitalize: 'none',
										autoCorrect: 'off',
										spellCheck: false,
										disabled: busy || !writable,
										onChange: (event) => setKeyText(event.target.value)
									})),
								h('div', { className: 'qwm__formActions' },
									h('button', {
										type: 'submit',
										className: 'qwm__btn qwm__btn--primary',
										disabled: busy || !writable
									}, busy ? t('preset.saving') : t('preset.save')),
									h('a', {
										className: 'qwm__link',
										href: PLATFORM_URL,
										target: '_blank',
										rel: 'noreferrer'
									}, t('preset.getKey'))))
							: null,
						phase === 'ready'
							? h('p', { className: 'qwm__footnote', style: { margin: 0 } }, t('preset.accountsHint'))
							: null,
						phase === 'ready' && !writable
							? h('p', { className: 'qwm__footnote', style: { margin: 0 } }, t('readonly.hint'))
							: null,
						notice === null
							? null
							: h('p', {
								className: `qwm__notice qwm__notice--${notice.tone === 'ok' ? 'ok' : 'error'}`,
								role: notice.tone === 'ok' ? 'status' : 'alert'
							}, notice.text)));
			}

			ctx.effect(() => ctx.locale.register(LOCALE_NS, { zh: ZH, en: EN }), 'dsh-qwen-metadata: dictionaries');
			ctx.effect(() => installStyles(), 'dsh-qwen-metadata: styles');
			ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({
				name: 'settings.section',
				id: PAGE_ID,
				order: PAGE_ORDER,
				label: () => t('page.title'),
				locale: LOCALE_NS
			}, () => h(KeyPanel))), 'dsh-qwen-metadata: settings section');
			ctx.effect(() => ctx.slots.inject('settings.models.footer', () => ctx.slots.register({
				name: 'settings.models.footer',
				id: 'qwen-preset',
				order: 100
			}, () => h(PresetCard))), 'dsh-qwen-metadata: models footer');
		};

		return module.exports;
	}
});
