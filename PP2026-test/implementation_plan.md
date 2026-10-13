# PPAssistant 网站自动化测试计划

## 目标

为已部署的 ITU PPAssistant 网站 (`https://www.itu.int/assistant/pp-26/`) 创建一套完整的自动化测试方案，包含测试脚本和双语（中英文）测试报告 Word 文档。

---

## 1. 测试方法论 (Testing Methodology)

### 自动化测试一般怎么做？

Web 应用自动化测试通常分为以下层次：

| 测试层次 | 说明 | 工具 |
|---|---|---|
| **E2E 端到端测试** | 模拟真实用户操作浏览器，验证完整用户流程 | Playwright / Cypress / Selenium |
| **API 测试** | 直接调用后端接口，验证请求/响应格式和状态码 | Postman / REST Client / fetch |
| **可访问性测试** | 检查 ARIA 标签、键盘导航、色彩对比度等 | axe-core / Lighthouse |
| **性能测试** | 页面加载时间、资源大小、Core Web Vitals | Lighthouse / WebPageTest |
| **安全合规测试** | HTTP 安全头、HTTPS 配置、Cookie 策略 | curl / 自定义脚本 |

**本次方案选择 Playwright**：它是目前最主流的 E2E 测试框架，支持 Chromium/Firefox/WebKit，可利用用户已登录的 Edge 浏览器 Session（通过 `storageState` 复用 Cookie/Token），避免需要在脚本中硬编码密码。

### 要测试哪些功能？

根据对源码的完整分析，本应用包含 **9 个页面 / 路由**，**4 个侧边栏导航项**，以及 **认证、聊天、文件上传、翻译、文档编辑** 等核心功能。

---

## 2. 测试覆盖范围

### 2.1 所有页面/路由

| # | 页面名称 | URL 路径 | 是否需要登录 | 主要功能 |
|---|---|---|---|---|
| 1 | PP Info Desk Agent (首页) | `/ai-agent` | 否 | 聊天入口、示例查询、文件拖放 |
| 2 | Chat Conversation | `/ai-agent/chat/:sessionId` | 否 | SSE 实时聊天、Markdown 渲染、点赞/复制 |
| 3 | PP Documents Agent | `/pp-documents-agent` | **是** | 文档分类查询、会话历史 |
| 4 | PP Documents Chat | `/pp-documents-agent/chat/:sessionId` | **是** | 文档问答聊天 |
| 5 | Editing Tool | `/editing-tool` | 否 | 文本编辑、字数统计、设置面板 |
| 6 | Translate | `/translate` | 否 | 多语言翻译、引擎选择、文件上传 |
| 7 | Login | `/login` | 否 | 用户登录 |
| 8 | Register | `/register` | 否 | 用户注册 |
| 9 | Disclaimer / 404 | `/disclaimer`, `/**` | 否 | 错误/免责页面 |

### 2.2 测试类别

| 测试类别 | 测试点 |
|---|---|
| **TC-01: 页面加载与渲染** | 所有页面 HTTP 200，标题/关键元素可见，无 JS 控制台错误 |
| **TC-02: 侧边栏导航** | 4 个导航项点击跳转正确，active 状态高亮，Logo 可见 |
| **TC-03: 认证流程** | 登录/注册表单验证，authGuard 未登录重定向，logout 清除 token |
| **TC-04: Info Desk Agent** | 示例查询点击，textarea 自动填充，提交创建会话 |
| **TC-05: 聊天对话** | 消息发送，SSE 流式响应，Markdown 渲染，源文档引用，点赞/复制 |
| **TC-06: PP Documents Agent** | 分类 Tab 切换，筛选查询卡片，会话历史列表 |
| **TC-07: Editing Tool** | 字数统计，设置面板滑块/开关，右侧抽屉 |
| **TC-08: Translate** | 语言选择/交换，翻译引擎切换，文件上传进度 |
| **TC-09: 反馈系统** | 反馈面板打开，标签选择，提交成功 toast |
| **TC-10: 响应式布局** | 移动端侧边栏抽屉，汉堡菜单，768px 断点 |
| **TC-11: 可访问性** | 对比度/字体调节按钮，ARIA 标签 |
| **TC-12: 错误处理** | 404 页面渲染，无效路由捕获 |
| **TC-13: API 健康检查** | 后端 health endpoint、静态资源状态码 |

---

## 3. 技术方案

### 3.1 项目结构

```
PP2026-test/
├── playwright.config.ts          # Playwright 配置
├── package.json                  # 依赖声明
├── auth-state.json               # 从 Edge 导出的登录态 (运行时生成)
├── tests/
│   ├── 01-page-loading.spec.ts   # 页面加载测试
│   ├── 02-navigation.spec.ts     # 侧边栏导航测试
│   ├── 03-auth.spec.ts           # 认证流程测试
│   ├── 04-info-desk.spec.ts      # Info Desk 功能测试
│   ├── 05-chat.spec.ts           # 聊天对话测试
│   ├── 06-pp-documents.spec.ts   # PP Documents Agent 测试
│   ├── 07-editing-tool.spec.ts   # 编辑工具测试
│   ├── 08-translate.spec.ts      # 翻译工具测试
│   ├── 09-feedback.spec.ts       # 反馈系统测试
│   ├── 10-responsive.spec.ts     # 响应式布局测试
│   ├── 11-accessibility.spec.ts  # 可访问性测试
│   ├── 12-error-handling.spec.ts # 错误处理测试
│   └── 13-api-health.spec.ts     # API 健康检查测试
├── scripts/
│   ├── export-auth-state.ts      # 导出 Edge 登录态脚本
│   └── generate-report.ts        # 生成 Word 文档脚本
├── reports/
│   ├── PPAssistant_Test_Report_EN.docx   # 英文测试报告
│   └── PPAssistant_Test_Report_CN.docx   # 中文测试报告
└── test-results/                 # Playwright 自动截图/视频
```

### 3.2 关键技术选型

- **Playwright** (`@playwright/test`): E2E 浏览器自动化
- **docx** (`docx` npm 包): 程序化生成格式化 Word 文档
- **Edge 通道**: 使用 `channel: 'msedge'` 配置复用用户已安装的 Edge 浏览器

### 3.3 认证策略

由于用户已在 Edge 浏览器上登录，采用两种策略：
1. **公开页面**: 直接访问，无需认证
2. **受保护页面** (`/pp-documents-agent`): 提供脚本从 Edge 浏览器导出 `localStorage` 中的 `itu_access_token` 和 `itu_user_info`，通过 Playwright 的 `storageState` 注入到测试会话中

---

## 4. 交付物

| 交付物 | 路径 | 说明 |
|---|---|---|
| Playwright 测试脚本 | `PP2026-test/tests/*.spec.ts` | 13 个测试文件覆盖所有功能点 |
| 英文 Word 报告 | `PP2026-test/reports/PPAssistant_Test_Report_EN.docx` | 完整测试方法论 + 测试用例 + 结果 |
| 中文 Word 报告 | `PP2026-test/reports/PPAssistant_Test_Report_CN.docx` | 完整测试方法论 + 测试用例 + 结果 |
| 配置文件 | `PP2026-test/playwright.config.ts` | Playwright 运行配置 |
| 辅助脚本 | `PP2026-test/scripts/` | 认证导出 + 报告生成脚本 |

---

## 5. 执行流程

1. 在 `PP2026-test/` 目录初始化 npm 项目并安装依赖
2. 编写所有测试脚本
3. 运行测试 (`npx playwright test`)
4. 收集测试结果
5. 生成双语 Word 文档
6. 将所有文件输出到 `PP2026-test/` 目录

---

## Open Questions

> [!IMPORTANT]
> **认证问题**：PP Documents Agent 页面需要登录才能访问。目前方案是通过脚本复用 Edge 的登录态。如果你的 Edge 浏览器正在运行中，Playwright 可以连接到它来获取 Cookie/Token。请确认：
> 1. 你是否有一个测试账号的用户名/密码可以直接在脚本中使用？还是只能通过复用 Edge 的已登录态？
> 2. 你希望测试脚本实际执行并生成真实结果，还是只需要测试脚本框架 + 预期结果模板？

> [!NOTE]
> **测试安全性**：本方案仅进行非破坏性的只读测试（页面加载、UI 交互、导航验证），不会进行任何注入攻击、压力测试或修改数据的操作。

---

## Verification Plan

### Automated Tests
- `npx playwright test` — 运行全部 13 个测试套件
- `npx playwright show-report` — 查看 HTML 格式测试报告

### Manual Verification
- 检查生成的 Word 文档格式和内容是否正确
- 确认测试截图/视频是否已保存到 `test-results/`
