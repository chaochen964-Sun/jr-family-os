# JR OS · v78 · 脱敏源码

仅供开发交接，不包含生产绑定、私人记录或已签名快捷指令。经营报表与历史基线为空，家庭、物业、商店名称和学习进度为占位。不要直接部署覆盖正式站；须在私有环境恢复对应配置、原标识及私有数据。drizzle/ 原样保留；最后一个文件不证明线上执行状态。勿提交任何实际配置或账单。

## 本地启动

需要 Node.js 22.13+。

```bash
pnpm install --frozen-lockfile
pnpm dev
```

## 数据与文件

- `db/schema.ts` 是当前可运行站点的关系数据模型（Cloudflare D1 / SQLite）。
- 模型采用 Supabase/PostgreSQL 风格的 workspace、module、ownership 与审计边界，后续迁移到 PostgreSQL 时业务实体无需重新设计。
- `.openai/hosting.json` 声明 `DB`（结构化数据）和 `FILES`（附件与原文件）两个逻辑存储。
- AI 输出落入 `briefings`、`recommendations` 与 `weekly_reports`，不依赖聊天记录。

完整架构、页面、MVP 和开发顺序见 `docs/SYSTEM_ARCHITECTURE.md`。
