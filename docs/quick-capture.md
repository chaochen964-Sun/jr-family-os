# JR 随手记

入口：`/capture`。快捷指令听写中文，将文本复制到剪贴板作登录中断时的备用，再 URL 编码后交给 `/capture#text=...`。接收页恢复同一标签页内的草稿并显示确认表单，只有点击「保存到 JR」才调用已有 `/api/notes`。成功后清空输入，记录位于「待办与接入 → 备忘录」。不推断时间、不创建提醒、不自动转待办。

保持 Sites 私人访问范围及 notes API 的所有者、同源校验；快捷指令不包含密码、访问令牌、数据库凭据或家庭资料。URL fragment 不随正常 HTTP 请求发送给服务器；草稿存入 sessionStorage 成功后清除 fragment。sessionStorage 仅保护当前标签页，关闭标签页可能丢失未保存草稿；实际跨设备记录仍由 D1 保存。若登录跳转未保留 fragment，可手动粘贴剪贴板中的听写内容。

如果此标签页已有未保存内容，新口述会追加并提示核对；不会静默覆盖。超长内容拒绝合并，原草稿保留。重试沿用同一 UUID，复用现有 API 的幂等性。此版本没有浏览器外的直接后台写入功能。

快捷指令源文件在 `tools/shortcuts/JR-Quick-Note.plist`，已签名安装文件在 `public/shortcuts/JR-Quick-Note.shortcut`。Apple 的签名仅保证文件可分发，不表示已在用户 iPhone 上完成听写、登录和保存实测。

## Direction contract

THESIS: Operate 模式，单一输入框与明确保存按钮，减少在完整家庭面板中寻找输入入口的步骤。

OWN-WORLD: 延续 DESIGN.md 的钴蓝、象牙白、宝石标识与现有 notes/operations 表单，不更改整体视觉系统。

STORY: 用户口述或输入，核对，保存，看到真实服务器成功结果；需要安排时回到备忘录转为待办。

FIRST VIEWPORT: 紧凑标题与返回链接；正文输入占主体，计数与保存按钮紧跟输入，安装说明折叠于下方。

FORM: 已明确的窄范围功能扩展，直接复用既有表单结构，不进行新视觉方案选择。

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
# Smart capture extension — 2026-09-27

`/capture/smart` accepts separate original dictation (`#text`) and Apple model suggestions (`#model`, JSON). No automatic save. Review title, note/task/event type, visible category, Brisbane date/time, and reminder opt-in. Categories are stored as searchable title prefixes; this does not add book-specific notebooks. Saving uses the owner-only same-origin notes API; a transaction stores a receipt note and, for tasks/events, one real agenda item. Stable IDs protect retries. Existing records are not overwritten by a repeated capture.

One signed native Shortcut, `JR智能随手记`, handles both dictation/classification and JR's reminder handoff. The website cannot verify iOS execution: after JR save, it shows an explicit reminder button. The native branch asks for confirmation, creates a timed reminder in the default list, then reports success. Do not call this two-way sync. A user retrying the reminder button must cancel if already added. Changes/completion in either app are independent. Phone permissions, notifications, Focus settings and actual execution require a device trial; signing alone proves none of these.

## Shortcut v2.1 repair — 2026-09-27

The user's iPhone screenshots exposed a serialization error: condition `1001` displays "is in the last" and requests missing date-range parameters. All four existence checks now use `WFCondition=100` ("has any value"). The title/due/body dictionary reads explicitly select `Value`, and both URL Encode string slots use `WFTextTokenString` with connected output variables. Regenerate with `python3 tools/shortcuts/build-smart-capture.py`, check with `python3 tools/shortcuts/check-smart-capture.py`, then sign the generated binary with Apple's `shortcuts sign` command. The regression verifies the native fields and Chinese/JSON handoff including reserved URL characters; it does not simulate iOS execution.

Replace the installed shortcut, retaining the exact name `JR智能随手记` for the reminder callback. Apple Intelligence also requires matching supported device and Siri languages and downloaded models; the user's screenshot explicitly reported a language mismatch. Check Settings → General → Language & Region and Settings → Apple Intelligence & Siri → Language. Chinese dictation remains explicitly `zh-CN`. See [Apple's requirements](https://support.apple.com/en-asia/121115). A real iPhone trial is still required for dictation, model availability, JR saving, and native reminders.

## Shortcut v2.2 compatibility adjustment — 2026-09-28

After model downloads completed, the user's iPhone showed "The model cannot provide a response for this request" at the model-response consumer. This establishes a model-response failure, not its cause. Apple's bundled `GetStartedWithModels.wflow` supports the existing `Apple Intelligence` cloud model identifier and `Dictionary` type, so neither was intrinsically invalid. Version 2.2 shortens the classification prompt and requests `Text` containing JSON; JR parses it directly, accepting an optional enclosing JSON code fence. Original dictation, manual review, date validation, reminder handoff, and the selected Apple cloud model are retained. This removes native dictionary generation/conversion as a possible failure point but cannot guarantee that Apple will answer a request. A native model error still aborts the shortcut; the previously copied dictation remains available for manual recovery. Do not describe this change as a verified fix until it passes a real iPhone trial. Static wiring checks and parser tests do not execute Apple Intelligence.

## Deletion and phone reminder handoff — 2026-09-28

The user confirmed that the current Shortcut now saves into JR. They reported that Drop still displayed the task and that no phone notification arrived. The former Drop was an `ignored` archive status, while opening a memo deliberately retained a focused task outside active filters. Task cards and agenda editors now offer a separate confirmed 「删除（Drop）」 action; `ignored` is visibly 「归档（保留）」. Existing archived records are left intact until the owner explicitly deletes them.

`delete_item` requires the owner session and a same-origin request; a sync token alone cannot delete. A D1 transaction records identity-only suppression metadata, removes linked notes, then removes the item. The marker table contains only item, source, external and owner identifiers, with no content. Source reimports and capture/note retries cannot resurrect the deleted content. Already-created native reminders and source-platform records are independent. A failed deletion retains the record; repeating a successful deletion is safe. The focused card clears, notes reload, and smart-capture receipts/pending reminders are removed after an authenticated item lookup returns 404.

After a confirmed JR save, an iPhone attempts to open the existing signed Shortcut, after persisting its receipt. A fallback button stays visible if the browser does not launch it. The user must still confirm the native action and see 「已添加到提醒事项」; JR cannot observe this result. The page never claims that selecting the checkbox or launching the Shortcut proves a notification is scheduled. No Shortcut reinstall is needed for this website-only change.

Validation: 13 targeted API/notes/rental/agenda checks passed, including deletion rollback, owner isolation, source reimport and stale capture retries. Desktop and phone fixture flows passed cancellation, failed-delete retention, focused-item and linked-note removal, failed-save suppression of handoff, one handoff attempt after successful phone save, and cleanup of deleted pending reminders. Browser tests intercepted the native URL boundary: actual iPhone app launch, permissions and timed notification delivery remain unverified. Existing lint findings in unrelated effect/link code remain; this change adds no lint findings.

## Smart surface direction contract

THESIS: One compact review form turns speech into a usable arrangement, with truthful separation of JR storage and native notification setup.
OWN-WORLD: Preserve the incumbent ivory, cobalt, ring logo, system Chinese text and Songti/Georgia heading. Reuse capture spacing, borders and mobile controls.
STORY: Inspect the extracted facts; choose a destination; save; use the explicit next action if a phone reminder is wanted.
FIRST VIEWPORT: Ring and title above title/type/category/date/time fields. Original dictation follows. The save button labels whether another reminder step follows. No new hero, decorative asset or dashboard.
FORM: Extension of the existing narrow Operate form; two columns only for related short fields, single column for title, text and actions.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
