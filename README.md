# DJL Order（内部代号 Maple）— 加拿大版 "在 AI 里点外卖"

> 在 ChatGPT / Claude / 任何 MCP agent 里一句话点餐，店内价，每单固定 $1，餐厅 0% 抽佣。

## Development

DJL Order lets people in Canada order restaurant food from ChatGPT, Claude or the web. Public repository. There is no licence file yet, so the code can be read but not reused.

**You need:** Node 24, pnpm (version in `package.json`), Docker, and [gitleaks](https://github.com/gitleaks/gitleaks) for the commit check.

```bash
pnpm install
docker compose up -d
pnpm db:migrate && pnpm db:seed
scripts/demo.sh start   # web :3000, api :4000, mcp :4100, worker. Test payments only.
pnpm check              # types, lint, architecture rules, unit tests
pnpm test:int           # integration tests on real Postgres
```

- **Where it stands and what is left:** [tasks/STATUS.md](tasks/STATUS.md)
- **How to work here:** [AGENTS.md](AGENTS.md) (rules), [docs/CODEBASE.md](docs/CODEBASE.md) (where code goes)
- **Changes:** a branch named `wp/<id>-<slug>`, Conventional Commits, and a small pull request with CI green
- **Secrets:** never commit them. Copy `.env.example` to `.env`; Stripe test keys go in `.env.stripe`. Both are ignored by git.
- **Security problems:** [SECURITY.md](SECURITY.md)

---

这个仓库包含完整的产品规格和代码（spec-driven），取代原来的 V4.0 PDF（371 页）+ 合同 zip。

## 结论速览

| 问题 | 结论 |
|---|---|
| 能做吗？ | **能做。** 技术上全部可用现成组件（MCP + Stripe Connect + Uber Direct/DoorDash Drive + Square）。真正的瓶颈是：平台审核、配送商开通、餐厅签约、税务/法务确认。 |
| 有人在做吗？ | 美国有：**Bites**（GV 领投 600 万美元种子轮，2026-12；ChatGPT 下单，$1/单，0 佣金）、**Square**（美国餐厅自动上 ChatGPT/Claude）、Uber Eats/DoorDash 的 ChatGPT 应用（仅美国，只能浏览或跳转）。**加拿大目前没人做 AI 对话点餐**；Google UCP 已宣布将进入加拿大。窗口期按"月"算。 |
| Bites 怎么送货？ | **自己没有骑手。** 用餐厅已有的配送服务（DoorDash Drive / Uber Direct 这类"按单租车队"），加自取。POS 对接走 Stream（Stream 已覆盖加拿大，所以 Bites 进加拿大很快——要抢时间）。 |
| App 还是 Web？ | **先 Web（PWA）+ 一个 MCP 服务器**。AI 里下单 → 跳转我们的结账页（Apple Pay 一键付）→ 不需要装 App。原生 App 等试点证明复购后再做（P1）。 |
| 怎么"打败 Uber"？ | **不正面打。** 把 Uber/DoorDash 的车队变成我们的供应商，在它们弱的地方赢：餐厅多留约 20% 收入、价格透明无隐藏费、AI 原生体验、加拿大合规（法语/魁北克/隐私法）、只上自愿加入的餐厅。先做自取，再做配送。 |
| ChatGPT 能自己下单吗？ | 能"下单到付款前一步"：agent 自动搜店、选菜、加购物车、算出含税总价，生成结账链接；**用户在结账页点一下付款**（OpenAI 规则：实物商品推荐外部结账；Claude 要求交易有人确认）。P1：已存卡在对话里确认后直接付。 |
| 这周能全部做完吗？ | **工程上能做完 staging 全流程**（7 个工作日，见 `tasks/PLAN.md`）：ChatGPT 开发者模式 + Claude 自定义连接器真实下单（测试卡）→ 餐厅平板接单 → 自取/沙盒配送 → 实时追踪。**这周做不完的**：OpenAI/Anthropic 上架审核、Uber/DoorDash 正式开通（5–10 天）、POS 合作协议、会计师/律师确认、餐厅 Stripe 实名。现实目标：**第 3 周第一笔真实订单**（多伦多 1–3 家餐厅，自取）。 |

## 文件地图

| 文件 | 内容 |
|---|---|
| [PRD.md](PRD.md) | 主 PRD（英文）：愿景、竞品、目标/非目标、用户旅程、需求索引、商业模式、决策、合规、风险、时间线、**V4.0 优化对照表（§14）** |
| [docs/system-map.html](docs/system-map.html) | 系统运营图：架构、下单时序、订单状态、资金流、全部功能、日常运营（浏览器打开） |
| [docs/CODEBASE.md](docs/CODEBASE.md) | **代码库架构**：目录地图、谁能引用谁、每个文件 ≤300 行、加新功能的步骤（`pnpm check:arch` 自动检查） |
| [AGENTS.md](AGENTS.md) | 给编码 agent 的总规则：技术栈、命令、工作流、安全/金钱/隐私铁律、完成标准 |
| [CLAUDE.md](CLAUDE.md) | Claude Code 入口（引用 AGENTS.md） |
| [tasks/PLAN.md](tasks/PLAN.md) | 7 天开发计划：Day 0 人工清单、3 条并行 agent 车道、每天工作包和验收 |
| [specs/00-architecture.md](specs/00-architecture.md) | 架构、仓库结构、技术栈、ADR、性能指标 |
| [specs/01-domain-model.md](specs/01-domain-model.md) | 完整数据库 DDL、状态机、不变量、事件（权威） |
| [specs/02-catalog-and-pos.md](specs/02-catalog-and-pos.md) | 菜单、营业时间、售罄、POS（平板直连 → Square → Clover → 聚合商） |
| [specs/03-cart-quote-checkout.md](specs/03-cart-quote-checkout.md) | 购物车、定价、税（各省）、报价快照、结账页 |
| [specs/04-payments-stripe.md](specs/04-payments-stripe.md) | Stripe Connect 直收、先授权后扣款、退款责任矩阵、争议、风控 |
| [specs/05-fulfillment-delivery.md](specs/05-fulfillment-delivery.md) | 自取（取餐码）、商家自送、Uber Direct/DoorDash Drive 调度、改派、迟到责任、追踪 |
| [specs/06-mcp-agent-channel.md](specs/06-mcp-agent-channel.md) | **MCP 服务器**：15 个工具、输入输出、组件（卡片 UI）、OAuth、ChatGPT/Claude 上架材料、评测 |
| [specs/07-consumer-web-ux.md](specs/07-consumer-web-ux.md) | 设计系统、每个页面的 UX 规格、无障碍、多语言 |
| [specs/08-merchant-dashboard.md](specs/08-merchant-dashboard.md) | 餐厅入驻（≤15 分钟）、接单平板、菜单管理、财务 |
| [specs/09-admin-ops.md](specs/09-admin-ops.md) | 后台审核、开关（kill switch）、异常队列、客服 |
| [specs/10-security-privacy-compliance.md](specs/10-security-privacy-compliance.md) | 威胁模型、加密、PIPEDA/Law 25、CASL、反隐藏收费、税务 |
| [specs/14-security-redteam.md](specs/14-security-redteam.md) | **防黑客**：红队计划、自动攻击测试（RT）、CI 安全关卡、渗透测试、漏洞赏金、写代码 AI 的安全规则 |
| [specs/11-edge-cases.md](specs/11-edge-cases.md) | 111 个边界情况（重复付款、超时、售罄、骑手取消、提示注入……） |
| [specs/12-testing-acceptance.md](specs/12-testing-acceptance.md) | 测试金字塔、验收用例、agent 评测、上线门槛 |
| [specs/13-ops-deploy.md](specs/13-ops-deploy.md) | 部署环境、环境变量、CI/CD、SLO 告警、14 个运维手册、备份恢复、试点成本（约 US$400–700/月） |
| [specs/DECISIONS-LOG.md](specs/DECISIONS-LOG.md) | 开发中的决策记录 |

## 怎么交给 Claude Code 开工

1. 先完成 `tasks/PLAN.md` 的 **Day 0 人工清单**（Stripe、域名、云、OAuth、Uber/DoorDash 申请——这些今天就要开始申请）。
2. 克隆这个仓库。
3. 在仓库里打开 Claude Code，第一句话：
   ```
   Read AGENTS.md, PRD.md and tasks/PLAN.md. Start Day 1, lane A, work package W0.1. Follow AGENTS.md workflow and definition of done.
   ```
4. 同时开另外两个 Claude Code 会话（各用一个 git worktree），分别做 lane B（MCP）和 lane C（Web/UI），同样指向 `tasks/PLAN.md` 对应的工作包。最多 3 个并行。
5. 每天结束看 `tasks/STATUS.md` 和 `specs/DECISIONS-LOG.md`，回答标了 `TODO(product)` 的问题。

## 在 Claude 桌面版里试点餐（本机测试数据，不会真的扣款）

1. `scripts/demo.sh start` 启动全部服务（停止：`stop`，查看：`status`）。跑浏览器测试前先 `stop`，再用 `DEMO_PAYMENTS=mock MOCK_COURIER_STEP_SECONDS=600 scripts/demo.sh start` 启动：测试需要内置支付，而且模拟骑手不能自己移动。测试会改动数据，最好把 `DATABASE_URL` 指向数据库的副本。
2. 在 Claude 的 `claude_desktop_config.json` 的 `mcpServers` 里加 `djl-order`：`command` 是 Node 24 的完整路径，`args` 是 `apps/mcp/scripts/claude-local.mjs` 的完整路径。
3. 完全退出 Claude 再打开，然后说："Find me the best noodles near M5T 2G4"。

## 需要你本周拍板的事（PRD §12）
品牌名/域名（不能像 Bites）· 会计师确认税务模型 · 律师确认 RPAA 和条款 · 试点街区和前 10 家餐厅 · 试点客服时间。
