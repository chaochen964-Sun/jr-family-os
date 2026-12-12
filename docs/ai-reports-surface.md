# JR AI 分析入口

## Direction contract

THESIS: 在已有月账和周报里完成“检查资料—生成—核对保存”，不是新建聊天机器人。

OWN-WORLD: 沿用 JR 的暖白画纸、钴蓝操作色、系统中文正文与既有表单；不增加装饰图片或新视觉主题。

STORY: 用户先看到将发往 OpenAI 的范围、JR 共用的 US$20 月预算和缺项，再主动生成。模型输出不改原账、不创建待办、不覆盖已有周报。

FIRST VIEWPORT: 月账入口位于原 GPT 摘要位置；周报入口位于现有工具栏下。紧凑说明与按钮在前，资料预览和结果逐步展开，手机改成单列。

2026-11-03：AI 参谋页新增相同的检查与生成入口，保留原本的规则汇总。仅发送当前手动任务与今起七天的日程、房态摘要，简报不自动保存；沿用相同的密钥、费用预留和三个功能合计每月 US$20 上限。

FORM: 现有 Operate 页面的局部扩展，code-led；不适用视觉方向抽签。保留复制导出、刷新与手动编辑。已有周报采用保留原文的追加预览，并继续使用版本冲突保护。

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## 2026-11-02 收尾记录

- 独立界面复查 verdict: **ship**，仅针对本地真实组件的月账与周报界面；不代表真实 API、线上权限或部署已验证。
- 已检查四张桌面/390px 手机截图；月账显式保存、周报原文追加草稿、未配置禁用均可辨。没有新增图片、字体或动效。
- 文档核对确认沿用现有 Operate 体系。保留 DESIGN.md 与既有 sidecar，不借本次增量修复已有文档格式。局部700px断点与外壳720px差异仅记录，未另行扩大改版。
- 检测器启动被拒绝，未宣称机器扫描通过。78项相关测试通过，正式构建通过；截图为独立测试夹具，不含真实家庭资料。
- 当前阻碍：OpenAI Developers 官方安全授权尚未启用，故没有配置真实密钥、付费联通或发布。后续从 `docs/ai-reports.md` 的授权和费用限制继续。
