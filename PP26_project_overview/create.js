import fs from "node:fs";
import path from "node:path";
import {
  AlignmentType,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImportedXmlComponent,
  LevelFormat,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  convertInchesToTwip,
} from "docx";

const outputPath = process.argv[2];
if (!outputPath) {
  throw new Error("Usage: node create.js /absolute/path/output.docx");
}

const outputDir = path.dirname(outputPath);
fs.mkdirSync(outputDir, { recursive: true });

const T = String.raw;
const docTitle = T`PP26 ITU AI Platform 项目综述报告`;
const palette = {
  dark: "1F3864",
  primary: "2E5395",
  light: "8496B0",
  border: "D6DCE5",
  fill: "EDF1F8",
};

const font = {
  ascii: "Times New Roman",
  hAnsi: "Times New Roman",
  cs: "Times New Roman",
  eastAsia: "SimSun",
};

const run = (text, options = {}) =>
  new TextRun({ text, font, size: 24, ...options });

const para = (children, options = {}) =>
  new Paragraph({
    spacing: { after: 160, line: 300 },
    ...options,
    children: Array.isArray(children) ? children : [children],
  });

const bodyPara = (text, options = {}) =>
  para(run(text), {
    indent: { firstLine: convertInchesToTwip(0.33) },
    ...options,
  });

const bullet = (text) =>
  para(run(text), { numbering: { reference: "bullets", level: 0 } });

const heading = (text, level = 1) =>
  para(run(text, { bold: true, size: level === 1 ? 30 : 26, color: palette.dark }), {
    heading: level === 1 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2,
    spacing: { before: 280, after: 140 },
  });

const cell = (text, options = {}) =>
  new TableCell({
    children: [para(run(text))],
    margins: { top: 100, bottom: 100, left: 120, right: 120 },
    ...options,
  });

const cellWidth = (widths, i) => ({ size: widths[i], type: WidthType.DXA });

const makeTable = (widths, headerTexts, rows) =>
  new Table({
    width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA },
    columnWidths: widths,
    rows: [
      new TableRow({
        tableHeader: true,
        children: headerTexts.map((t, i) =>
          cell(t, {
            shading: { type: ShadingType.CLEAR, fill: palette.fill },
            width: cellWidth(widths, i),
          }),
        ),
      }),
      ...rows.map(
        (r) =>
          new TableRow({
            children: r.map((t, i) => cell(t, { width: cellWidth(widths, i) })),
          }),
      ),
    ],
  });

const xmlEscape = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const toc = (entries) => {
  const cached = entries
    .map(({ title: entryTitle, level, page }) => {
      const indent = Math.max(0, level - 1) * 360;
      return `<w:p>
        <w:pPr>
          <w:pStyle w:val="TOC${level}"/>
          <w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9000"/></w:tabs>
          <w:ind w:left="${indent}"/>
        </w:pPr>
        <w:r><w:t>${xmlEscape(entryTitle)}</w:t></w:r>
        <w:r><w:tab/></w:r>
        <w:r><w:t>${xmlEscape(page)}</w:t></w:r>
      </w:p>`;
    })
    .join("");

  return ImportedXmlComponent.fromXmlString(`<w:sdt xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:sdtPr><w:alias w:val="目录"/></w:sdtPr>
    <w:sdtContent>
      <w:p>
        <w:r>
          <w:fldChar w:fldCharType="begin" w:dirty="true"/>
          <w:instrText xml:space="preserve"> TOC \\o &quot;1-3&quot; \\h \\z \\u </w:instrText>
          <w:fldChar w:fldCharType="separate"/>
        </w:r>
      </w:p>
      ${cached}
      <w:p><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>
    </w:sdtContent>
  </w:sdt>`).root[0];
};

// ---------- 正文内容 ----------

const stackTable = makeTable(
  [2000, 4200, 2400],
  [T`层级`, T`技术`, T`说明`],
  [
    [T`前端`, T`Angular 18（Standalone + Signals + 懒加载）、Tailwind CSS v3、IBM Carbon Components、marked + DOMPurify、Jest`, T`流式聊天 UI、RAG 引用卡片、深色主题与三档字体无障碍`],
    [T`后端框架`, T`FastAPI（异步 ASGI）、Pydantic DTO、SSE 流式响应`, T`OpenAPI 交互文档、REST + SSE 双协议`],
    [T`Agent 编排`, T`LangGraph StateGraph`, T`Router 节点（LLM 意图判断）→ Retrieve / Direct 双分支 → RAG 生成`],
    [T`RAG 检索`, T`OpenAI text-embedding-3-small（1536 维）+ Qdrant`, T`query_points API，支持 category 元数据过滤`],
    [T`数据与缓存`, T`PostgreSQL 16（SQLAlchemy 2.0 asyncpg）、Redis 7、Alembic`, T`会话/消息持久化、会话文件 24h TTL 缓存、schema 迁移`],
    [T`认证安全`, T`JWT Bearer（8 小时）+ bcrypt`, T`HS256 令牌、密码 Salt 哈希`],
    [T`文档处理`, T`pdfplumber、RecursiveCharacterTextSplitter、BeautifulSoup`, T`PDF 提取、chunk_size=1000 / overlap=200、网页抓取入库`],
    [T`工程方法`, T`TDD（pytest 21 项全过）、ADR、Playwright E2E`, T`Mock/真实服务可替换抽象层、跨机打包脚本`],
  ],
);

const adrTable = makeTable(
  [1000, 2600, 4700],
  [T`编号`, T`主题`, T`核心决策`],
  [
    [T`ADR 0001`, T`混合检索与重排序`, T`Dense（Top-20）+ BM25（Top-20）RRF 融合召回，再用 BGE-Reranker 交叉注意力精排至 Top-5，解决 ITU 决议编号、条款号等精确代号在纯向量检索下的失真。`],
    [T`ADR 0002`, T`结构感知切片与面包屑注入`, T`按 Heading 层级在条款语义边界切片，每片头部注入 [Context Path: ITU PP-22 > Resolution 130 > Section 2] 层级路径，解决大模型断章取义与幻觉。`],
    [T`ADR 0003`, T`工作流引导的 ToolCalling 复合 Agent`, T`LangGraph 状态机做确定性主干，节点内开放具名工具调用（如 qdrant_hybrid_search_tool），兼顾工程可控性与模型灵活性。`],
    [T`ADR 0004`, T`Ragas 量化评估 + 黄金数据集`, T`构建 50~100 组 ITU 黄金问答，自动化计算 Faithfulness、Answer Relevance、Context Recall/Precision 四项指标，实现迭代 CI/CD 化回归。`],
  ],
);

const roadmapTable = makeTable(
  [2600, 5700],
  [T`方向`, T`具体目标`],
  [
    [T`ADR 方案落地`, T`retriever.py 落地 BM25 + BGE-Reranker 两阶段检索；ingest.py 落地结构感知切片与面包屑注入；Router 节点重构为具名 ToolCalling 节点；Ragas + 50 组黄金数据集评分。`],
    [T`回答质量调优`, T`Router 在模糊领域提问下的 retrieve/direct 判定准确率、RAG 系统 Prompt 降幻觉与强制引用格式、Qdrant top-k 与切片参数（1000/200）评估、LLM 延迟与流稳定性基准。`],
    [T`认证安全升级`, T`Access Token（60 分钟）+ Refresh Token（7 天）双 Token 旋转刷新策略。`],
    [T`生产部署修复（上线前阻断项）`, T`修复 AWS API Gateway SSL 证书链；补齐 HSTS / CSP / X-Frame-Options / nosniff 安全头；修复 runtime.js 部署缓存错位；恢复 OAuth revoke 与 NMT 翻译接口；修正 woff2 MIME 类型；开启 Gzip/Brotli 压缩。`],
    [T`工程化完善`, T`Redis LangGraph Checkpointer（多轮状态持久化）、前后端全量 Docker 容器化编排、边界异常测试（LLM 超时、流中断、大文件、非法 JWT）。`],
  ],
);

const sections = [
  {
    title: T`一、项目定位`,
    level: 1,
    page: 1,
    children: [
      bodyPara(T`本项目是为 ITU 全权代表大会（PP-26，目标 2026 年 11 月上线 ITU 内网生产环境）打造的 AI 协作平台，解决大会职员在海量决议、宪章、公约、贡献文件中人工检索低效的问题。平台包含四大功能模块：PP Info Desk Agent（全库 RAG 问答）、PP Documents Agent（按文件类别过滤的 RAG 问答）、Editing Tool（AI 润色起草）、Translate（多引擎六语种文件翻译）。`),
      bodyPara(T`项目采用前后端并行开发的协作模式：前端先行以 Mock 数据完成全部 UI 与交互开发，通过抽象服务接口层（ChatApiService）保证后端接入时组件层零改动。`),
    ],
  },
  {
    title: T`二、开发过程`,
    level: 1,
    page: 2,
    children: [
      heading(T`2.1 需求与规划阶段（2026-06 前后）`, 2),
      bodyPara(T`通过 grill-me 评审会话产出 PRD（35 条用户故事、架构与测试决策）与 13 个带依赖排序和验收标准的 Issue 任务拆解，明确了 Tailwind 统一样式、JWT 认证、SSE 流式契约、Jest 测试等关键决策。`),
      heading(T`2.2 前端 UI 构建阶段`, 2),
      bodyPara(T`基于 Angular 18 完成全部页面开发，随后逐一落地 13 个 Issue：Tailwind 统一迁移、环境与 ApiService 骨架、MarkdownPipe（marked + DOMPurify 防 XSS）、全局通知服务、Mock 分类过滤、Sidebar 历史时间分组、深色主题、三档字体无障碍、404 页面、Jest 测试骨架等。后续会话继续完成全局搜索框标准化、移动端响应式修复、全视口拖拽上传、流式动画打磨等体验优化。`),
      heading(T`2.3 后端微服务开发阶段`, 2),
      bodyPara(T`backend/pp-docs-agent 基于 FastAPI + LangGraph 构建混合 RAG Agent：实现 JWT 认证（PyJWT + bcrypt）、PostgreSQL 会话持久化（SQLAlchemy 2.0 异步）、Qdrant 向量检索、Redis 会话文件缓存、SSE 流式输出，以及 pdfplumber PDF 离线入库管线。`),
      heading(T`2.4 前后端联调与质量保障阶段`, 2),
      bodyPara(T`完成接口对齐（ChatApiService 抽象边界、SSE chunk 契约 {id, content, done, error}、proxy 反向代理）并联调；建立 21 项 pytest 全绿灯的 TDD 测试套件，修复了 Prompt 中花括号导致 KeyError 崩溃、Router 决策正则提取等隐患；前端实现 RAG 引用文献卡片（决议全称、分类徽章、相似度百分比）。`),
      heading(T`2.5 测试与上线前诊断阶段`, 2),
      bodyPara(T`产出 Playwright E2E 自动化测试方案（13 个测试套件、双语 Word 报告）；2026-07-29 对生产门户 assistant.itu.int 进行上线前扫描，发现 AWS 聊天后端 SSL 证书校验失败、缺失 HSTS/CSP/X-Frame-Options 安全头、runtime.js 404、OAuth/翻译接口失效等阻断项，形成整改清单。`),
    ],
  },
  {
    title: T`三、核心技术栈`,
    level: 1,
    page: 4,
    children: [
      bodyPara(T`项目前后端一体化，核心技术栈归纳如下：`),
      stackTable,
    ],
  },
  {
    title: T`四、企业级架构决策（ADR 0001–0004）`,
    level: 1,
    page: 5,
    children: [
      bodyPara(T`后端为生产化演进沉淀了 4 份架构决策记录，均处于"已采纳、待实施"状态：`),
      adrTable,
    ],
  },
  {
    title: T`五、后续改进方向与目标`,
    level: 1,
    page: 6,
    children: [
      bodyPara(T`下一阶段工作按四个方向推进，其中生产部署修复为 2026 年 11 月上线前的阻断项：`),
      roadmapTable,
    ],
  },
  {
    title: T`六、总体演进目标`,
    level: 1,
    page: 7,
    children: [
      bodyPara(T`项目的总体目标是：从"前后端联调完成、测试全绿"的原型态，走向"混合检索 + 结构化切片 + 工具化 Agent + 量化评估"四位一体的生产级企业 RAG 系统，并在 2026 年 11 月前完成安全与部署整改后正式上线 ITU 内网生产环境。`),
    ],
  },
  {
    title: T`附录：主要参考文档`,
    level: 1,
    page: 7,
    children: [
      bullet(T`README.md —— 项目架构全景、迁移部署指南、Roadmap`),
      bullet(T`prd.md / issues.md —— 产品需求与 13 个 Issue 任务拆解`),
      bullet(T`INTEGRATION_GUIDE.md —— 前后端接口契约与 SSE 集成指南`),
      bullet(T`pp26-handoff.md / pp26-handoff_2.md —— 前端交接文档`),
      bullet(T`backend/pp-docs-agent/CONTEXT.md / HANDOFF_PP26.md / README.md —— 后端架构、文件角色与交接`),
      bullet(T`docs/adr/0001–0004 —— 四份架构决策记录`),
      bullet(T`PP2026-test/implementation_plan.md / ppassistant_test_report.md —— E2E 测试方案与上线前诊断报告`),
    ],
  },
];

// ---------- 组装文档 ----------

const children = [];

// 封面
children.push(
  para(run(T`ITU AI Platform`, { bold: true, size: 56, color: palette.dark }), {
    alignment: AlignmentType.CENTER,
    spacing: { before: 2400, after: 240 },
  }),
  para(run(T`PP26 项目综述报告`, { bold: true, size: 44, color: palette.primary }), {
    alignment: AlignmentType.CENTER,
    spacing: { after: 400 },
  }),
  para(run(T`开发过程 · 核心技术 · 改进方向`, { size: 26, color: palette.light }), {
    alignment: AlignmentType.CENTER,
    spacing: { after: 2400 },
  }),
  para(run(T`整理日期：2026-09-28`, { size: 24, color: palette.light }), {
    alignment: AlignmentType.CENTER,
  }),
  para(run(T`依据项目全部 Markdown 文档（PRD、Issue 清单、交接文档、ADR、测试报告）归纳整理`, { size: 22, color: palette.light }), {
    alignment: AlignmentType.CENTER,
  }),
);

// 目录页
children.push(
  para(run(T`目录`, { bold: true, size: 30, color: palette.dark }), {
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 240, after: 120 },
    pageBreakBefore: true,
  }),
  para(run(T`右键目录，选择"更新域"刷新页码。`, { italics: true, color: palette.light })),
  toc(sections.map(({ title, level, page }) => ({ title, level, page }))),
);

for (const section of sections) {
  children.push(heading(section.title, section.level));
  for (const c of section.children) children.push(c);
}

const doc = new Document({
  features: { updateFields: true },
  numbering: {
    config: [
      {
        reference: "bullets",
        levels: [
          {
            level: 0,
            format: LevelFormat.BULLET,
            text: "\u2022",
            alignment: AlignmentType.LEFT,
            style: { paragraph: { indent: { left: convertInchesToTwip(0.5), hanging: convertInchesToTwip(0.25) } } },
          },
        ],
      },
    ],
  },
  styles: {
    default: {
      document: { run: { font, size: 24 } },
    },
    paragraphStyles: [
      {
        id: "TOC1",
        name: "toc 1",
        basedOn: "Normal",
        quickFormat: true,
        run: { font, size: 24 },
      },
      {
        id: "TOC2",
        name: "toc 2",
        basedOn: "Normal",
        quickFormat: true,
        run: { font, size: 24 },
      },
    ],
  },
  sections: [
    {
      properties: {
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 },
        },
      },
      headers: {
        default: new Header({
          children: [
            para(run(docTitle, { bold: true, color: palette.primary }), {
              alignment: AlignmentType.CENTER,
            }),
          ],
        }),
      },
      footers: {
        default: new Footer({
          children: [
            para(new TextRun({ children: [PageNumber.CURRENT] }), {
              alignment: AlignmentType.CENTER,
            }),
          ],
        }),
      },
      children,
    },
  ],
});

const buffer = await Packer.toBuffer(doc);
fs.writeFileSync(outputPath, buffer);
console.log("written:", outputPath);
