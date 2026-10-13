/**
 * Generate bilingual Word documents (Chinese + English) from Playwright test results.
 *
 * Reads the JSON test results from Playwright and produces two professionally
 * formatted .docx files with multi-level headings, tables, and status indicators.
 *
 * Usage: npx ts-node scripts/generate-report.ts
 */
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  HeadingLevel,
  AlignmentType,
  BorderStyle,
  ShadingType,
  TableOfContents,
  Header,
  Footer,
  PageNumber,
  NumberFormat,
  ImageRun,
} from 'docx';
import fs from 'fs';
import path from 'path';

// ---------- Types ----------
interface TestResult {
  title: string;
  fullTitle?: string;
  status: 'passed' | 'failed' | 'skipped' | 'timedOut';
  duration: number;
  errors?: string[];
}

interface SuiteResult {
  title: string;
  file: string;
  tests: TestResult[];
}

interface PlaywrightResults {
  suites: any[];
  stats?: { expected: number; unexpected: number; skipped: number; duration: number };
}

// ---------- Translations ----------
const i18n = {
  en: {
    title: 'ITU PPAssistant Automated Test Report',
    subtitle: 'End-to-End Testing Results & Methodology',
    date: 'Report Date',
    target: 'Target URL',
    tool: 'Testing Tool',
    browser: 'Browser',
    author: 'Automated Test Suite',
    tocTitle: 'Table of Contents',
    execSummary: '1. Executive Summary',
    execSummaryContent: 'This report presents the results of an automated End-to-End (E2E) test suite executed against the live ITU PPAssistant web application deployed at https://www.itu.int/assistant/pp-26/. The test suite was designed to verify page loading, navigation, authentication, chat functionality, document management, editing tools, translation features, feedback systems, responsive design, accessibility, error handling, and API health.',
    methodology: '2. Testing Methodology',
    methodologyContent: 'The automated test suite uses Playwright, the industry-standard browser automation framework, to simulate real user interactions with the deployed web application. Tests are executed against the production environment using Microsoft Edge browser channel.',
    methodApproach: '2.1 Testing Approach',
    approaches: [
      { name: 'E2E (End-to-End) Testing', desc: 'Simulates complete user workflows through the browser, verifying that the entire application stack works correctly from the UI to the backend.' },
      { name: 'Non-Destructive Testing', desc: 'All tests are read-only and do not modify any data on the production system. No injection attacks, stress tests, or data-altering operations are performed.' },
      { name: 'Session Reuse', desc: 'Authentication state is exported from the user\'s existing Edge browser login session, avoiding the need to store credentials in test scripts.' },
    ],
    methodCategories: '2.2 Test Categories',
    categories: [
      { id: 'TC-01', name: 'Page Loading & Rendering', desc: 'Verifies all pages load with HTTP 200, correct titles, and no JS console errors' },
      { id: 'TC-02', name: 'Sidebar Navigation', desc: 'Tests navigation item clicks, URL routing, and active state highlighting' },
      { id: 'TC-03', name: 'Authentication Flow', desc: 'Validates login/register forms, auth guard redirects, and session management' },
      { id: 'TC-04', name: 'Info Desk Agent', desc: 'Tests query input, example suggestions, and file attachment UI' },
      { id: 'TC-05', name: 'Chat Conversation', desc: 'Verifies chat UI structure, message display, and streaming indicators' },
      { id: 'TC-06', name: 'PP Documents Agent', desc: 'Tests category filtering, document query cards, and session history' },
      { id: 'TC-07', name: 'Editing Tool', desc: 'Validates character counter, settings panel, and text editing workspace' },
      { id: 'TC-08', name: 'Translation Tool', desc: 'Tests language selection, engine switching, and file upload interface' },
      { id: 'TC-09', name: 'Feedback System', desc: 'Verifies feedback panel, tag selection, and submission UI' },
      { id: 'TC-10', name: 'Responsive Design', desc: 'Tests mobile/tablet layouts, hamburger menu, and drawer overlays' },
      { id: 'TC-11', name: 'Accessibility', desc: 'Checks contrast/typography controls, ARIA labels, and keyboard navigation' },
      { id: 'TC-12', name: 'Error Handling', desc: 'Validates 404 page rendering and wildcard route catching' },
      { id: 'TC-13', name: 'API Health Check', desc: 'Verifies static asset delivery and API endpoint availability' },
    ],
    testResults: '3. Test Results',
    resultsSummary: '3.1 Results Summary',
    total: 'Total Tests',
    passed: 'Passed',
    failed: 'Failed',
    skipped: 'Skipped',
    duration: 'Total Duration',
    detailedResults: '3.2 Detailed Results by Suite',
    testName: 'Test Name',
    status: 'Status',
    durationMs: 'Duration (ms)',
    errorDetails: 'Error Details',
    statusPass: '✅ PASS',
    statusFail: '❌ FAIL',
    statusSkip: '⏭️ SKIP',
    statusTimeout: '⏱️ TIMEOUT',
    conclusion: '4. Conclusion & Recommendations',
    conclusionContent: 'The automated test suite provides comprehensive coverage of the PPAssistant application\'s core functionality. Results should be reviewed alongside manual testing observations. Any failed tests indicate areas requiring investigation.',
    recommendations: [
      'Investigate and fix any failing test cases',
      'Set up CI/CD integration to run these tests on every deployment',
      'Add more granular tests for edge cases as the application evolves',
      'Monitor test execution times to catch performance regressions',
      'Consider adding visual regression tests for UI consistency',
    ],
    appendix: '5. Appendix',
    appendixA: '5.1 Test Environment',
    appendixB: '5.2 Test File Inventory',
    pageRoutes: '2.3 Application Routes Tested',
  },
  cn: {
    title: 'ITU PPAssistant 自动化测试报告',
    subtitle: '端到端测试结果与方法论',
    date: '报告日期',
    target: '目标地址',
    tool: '测试工具',
    browser: '浏览器',
    author: '自动化测试套件',
    tocTitle: '目录',
    execSummary: '一、执行摘要',
    execSummaryContent: '本报告展示了针对已部署的 ITU PPAssistant Web 应用程序（https://www.itu.int/assistant/pp-26/）执行的自动化端到端（E2E）测试套件的结果。该测试套件旨在验证页面加载、导航、认证、聊天功能、文档管理、编辑工具、翻译功能、反馈系统、响应式设计、可访问性、错误处理和 API 健康状况。',
    methodology: '二、测试方法论',
    methodologyContent: '本自动化测试套件使用 Playwright（业界标准的浏览器自动化框架）来模拟真实用户与已部署 Web 应用程序的交互。测试在生产环境中使用 Microsoft Edge 浏览器通道执行。',
    methodApproach: '2.1 测试方法',
    approaches: [
      { name: 'E2E（端到端）测试', desc: '通过浏览器模拟完整的用户工作流程，验证从 UI 到后端的整个应用程序堆栈是否正常工作。' },
      { name: '非破坏性测试', desc: '所有测试均为只读操作，不会修改生产系统上的任何数据。不执行任何注入攻击、压力测试或数据修改操作。' },
      { name: '会话复用', desc: '从用户现有的 Edge 浏览器登录会话中导出认证状态，避免在测试脚本中存储凭据。' },
    ],
    methodCategories: '2.2 测试类别',
    categories: [
      { id: 'TC-01', name: '页面加载与渲染', desc: '验证所有页面以 HTTP 200 加载，标题正确，无 JS 控制台错误' },
      { id: 'TC-02', name: '侧边栏导航', desc: '测试导航项点击、URL 路由和活动状态高亮' },
      { id: 'TC-03', name: '认证流程', desc: '验证登录/注册表单、认证守卫重定向和会话管理' },
      { id: 'TC-04', name: 'Info Desk Agent', desc: '测试查询输入、示例建议和文件附件 UI' },
      { id: 'TC-05', name: '聊天对话', desc: '验证聊天 UI 结构、消息显示和流式传输指示器' },
      { id: 'TC-06', name: 'PP 文档 Agent', desc: '测试分类过滤、文档查询卡片和会话历史' },
      { id: 'TC-07', name: '编辑工具', desc: '验证字符计数器、设置面板和文本编辑工作区' },
      { id: 'TC-08', name: '翻译工具', desc: '测试语言选择、引擎切换和文件上传界面' },
      { id: 'TC-09', name: '反馈系统', desc: '验证反馈面板、标签选择和提交 UI' },
      { id: 'TC-10', name: '响应式设计', desc: '测试移动端/平板布局、汉堡菜单和抽屉覆盖层' },
      { id: 'TC-11', name: '可访问性', desc: '检查对比度/字体控件、ARIA 标签和键盘导航' },
      { id: 'TC-12', name: '错误处理', desc: '验证 404 页面渲染和通配符路由捕获' },
      { id: 'TC-13', name: 'API 健康检查', desc: '验证静态资源交付和 API 端点可用性' },
    ],
    testResults: '三、测试结果',
    resultsSummary: '3.1 结果汇总',
    total: '测试总数',
    passed: '通过',
    failed: '失败',
    skipped: '跳过',
    duration: '总耗时',
    detailedResults: '3.2 按套件的详细结果',
    testName: '测试名称',
    status: '状态',
    durationMs: '耗时 (ms)',
    errorDetails: '错误详情',
    statusPass: '✅ 通过',
    statusFail: '❌ 失败',
    statusSkip: '⏭️ 跳过',
    statusTimeout: '⏱️ 超时',
    conclusion: '四、结论与建议',
    conclusionContent: '本自动化测试套件对 PPAssistant 应用程序的核心功能提供了全面覆盖。测试结果应与手动测试观察结合审查。任何失败的测试用例都表示需要调查的领域。',
    recommendations: [
      '调查并修复所有失败的测试用例',
      '设置 CI/CD 集成，在每次部署时运行这些测试',
      '随着应用程序的发展，为边缘情况添加更细粒度的测试',
      '监控测试执行时间以捕获性能回归',
      '考虑添加视觉回归测试以确保 UI 一致性',
    ],
    appendix: '五、附录',
    appendixA: '5.1 测试环境',
    appendixB: '5.2 测试文件清单',
    pageRoutes: '2.3 被测应用路由',
  },
};

// ---------- Colors ----------
const COLORS = {
  primary: '1A5276',      // Deep blue
  secondary: '2E86C1',    // Medium blue
  accent: '17A589',       // Teal
  passGreen: '27AE60',
  failRed: 'E74C3C',
  skipGray: '95A5A6',
  timeoutOrange: 'F39C12',
  headerBg: 'D4E6F1',
  lightBg: 'F8F9FA',
  white: 'FFFFFF',
  black: '2C3E50',
  borderGray: 'BDC3C7',
};

// ---------- Helpers ----------
function statusText(status: string, lang: 'en' | 'cn'): string {
  const t = i18n[lang];
  switch (status) {
    case 'passed': return t.statusPass;
    case 'failed': return t.statusFail;
    case 'skipped': return t.statusSkip;
    case 'timedOut': return t.statusTimeout;
    default: return status;
  }
}

function statusColor(status: string): string {
  switch (status) {
    case 'passed': return COLORS.passGreen;
    case 'failed': return COLORS.failRed;
    case 'skipped': return COLORS.skipGray;
    case 'timedOut': return COLORS.timeoutOrange;
    default: return COLORS.black;
  }
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`;
}

// ---------- Parse Playwright Results ----------
function parseResults(rawData: any): SuiteResult[] {
  const suites: SuiteResult[] = [];

  function extractTests(suite: any, parentTitle = ''): void {
    const title = parentTitle ? `${parentTitle} > ${suite.title}` : suite.title;

    if (suite.specs) {
      for (const spec of suite.specs) {
        const lastSuite = suites[suites.length - 1];
        for (const test of spec.tests || []) {
          for (const result of test.results || []) {
            const testResult: TestResult = {
              title: spec.title,
              fullTitle: title + ' > ' + spec.title,
              status: result.status || 'skipped',
              duration: result.duration || 0,
              errors: result.errors?.map((e: any) => e.message || String(e)) || [],
            };

            if (lastSuite && lastSuite.title === suite.title) {
              lastSuite.tests.push(testResult);
            } else {
              suites.push({
                title: suite.title || spec.title,
                file: suite.file || '',
                tests: [testResult],
              });
            }
          }
        }
      }
    }

    if (suite.suites) {
      for (const child of suite.suites) {
        extractTests(child, title);
      }
    }
  }

  for (const suite of rawData.suites || []) {
    extractTests(suite);
  }

  return suites;
}

// ---------- Build Document ----------
function buildDocument(lang: 'en' | 'cn', suites: SuiteResult[]): Document {
  const t = i18n[lang];
  const now = new Date().toISOString().split('T')[0];

  // Calculate stats
  let totalPassed = 0, totalFailed = 0, totalSkipped = 0, totalDuration = 0;
  for (const suite of suites) {
    for (const test of suite.tests) {
      if (test.status === 'passed') totalPassed++;
      else if (test.status === 'failed') totalFailed++;
      else totalSkipped++;
      totalDuration += test.duration;
    }
  }
  const totalTests = totalPassed + totalFailed + totalSkipped;

  const cellBorder = {
    top: { style: BorderStyle.SINGLE, size: 1, color: COLORS.borderGray },
    bottom: { style: BorderStyle.SINGLE, size: 1, color: COLORS.borderGray },
    left: { style: BorderStyle.SINGLE, size: 1, color: COLORS.borderGray },
    right: { style: BorderStyle.SINGLE, size: 1, color: COLORS.borderGray },
  };

  const sections: any[] = [];

  // ===== Title Page =====
  sections.push(
    new Paragraph({ spacing: { before: 4000 } }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [
        new TextRun({ text: t.title, bold: true, size: 56, color: COLORS.primary, font: 'Calibri' }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 600 },
      children: [
        new TextRun({ text: t.subtitle, size: 28, color: COLORS.secondary, font: 'Calibri', italics: true }),
      ],
    }),
    new Paragraph({ spacing: { after: 200 } }),
    // Metadata table
    new Table({
      width: { size: 60, type: WidthType.PERCENTAGE },
      rows: [
        [t.date, now],
        [t.target, 'https://www.itu.int/assistant/pp-26/'],
        [t.tool, 'Playwright v1.63.0'],
        [t.browser, 'Microsoft Edge (Chromium)'],
      ].map(([label, value]) =>
        new TableRow({
          children: [
            new TableCell({
              width: { size: 30, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.SOLID, color: COLORS.headerBg },
              borders: cellBorder,
              children: [new Paragraph({ children: [new TextRun({ text: label, bold: true, size: 22, font: 'Calibri' })] })],
            }),
            new TableCell({
              width: { size: 70, type: WidthType.PERCENTAGE },
              borders: cellBorder,
              children: [new Paragraph({ children: [new TextRun({ text: value, size: 22, font: 'Calibri' })] })],
            }),
          ],
        })
      ),
    }),
    new Paragraph({ spacing: { after: 200 }, children: [] }),
  );

  // ===== 1. Executive Summary =====
  sections.push(
    new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 400, after: 200 }, children: [new TextRun({ text: t.execSummary, bold: true, color: COLORS.primary })] }),
    new Paragraph({ spacing: { after: 200 }, children: [new TextRun({ text: t.execSummaryContent, size: 22, font: 'Calibri' })] }),
  );

  // ===== 2. Methodology =====
  sections.push(
    new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 400, after: 200 }, children: [new TextRun({ text: t.methodology, bold: true, color: COLORS.primary })] }),
    new Paragraph({ spacing: { after: 200 }, children: [new TextRun({ text: t.methodologyContent, size: 22, font: 'Calibri' })] }),

    // 2.1 Approach
    new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 300, after: 150 }, children: [new TextRun({ text: t.methodApproach, bold: true, color: COLORS.secondary })] }),
  );
  for (const approach of t.approaches) {
    sections.push(
      new Paragraph({
        spacing: { after: 100 },
        bullet: { level: 0 },
        children: [
          new TextRun({ text: approach.name + ': ', bold: true, size: 22, font: 'Calibri' }),
          new TextRun({ text: approach.desc, size: 22, font: 'Calibri' }),
        ],
      }),
    );
  }

  // 2.2 Categories
  sections.push(
    new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 300, after: 150 }, children: [new TextRun({ text: t.methodCategories, bold: true, color: COLORS.secondary })] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          tableHeader: true,
          children: ['ID', lang === 'en' ? 'Category' : '类别', lang === 'en' ? 'Description' : '描述'].map(h =>
            new TableCell({
              shading: { type: ShadingType.SOLID, color: COLORS.primary },
              borders: cellBorder,
              children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, size: 20, color: COLORS.white, font: 'Calibri' })] })],
            })
          ),
        }),
        ...t.categories.map((cat, i) =>
          new TableRow({
            children: [cat.id, cat.name, cat.desc].map(val =>
              new TableCell({
                shading: i % 2 === 0 ? { type: ShadingType.SOLID, color: COLORS.lightBg } : undefined,
                borders: cellBorder,
                children: [new Paragraph({ children: [new TextRun({ text: val, size: 20, font: 'Calibri' })] })],
              })
            ),
          })
        ),
      ],
    }),
  );

  // 2.3 Routes
  sections.push(
    new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 300, after: 150 }, children: [new TextRun({ text: t.pageRoutes, bold: true, color: COLORS.secondary })] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          tableHeader: true,
          children: [lang === 'en' ? 'Route' : '路由', lang === 'en' ? 'Page' : '页面', lang === 'en' ? 'Auth Required' : '需要认证'].map(h =>
            new TableCell({
              shading: { type: ShadingType.SOLID, color: COLORS.primary },
              borders: cellBorder,
              children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, size: 20, color: COLORS.white, font: 'Calibri' })] })],
            })
          ),
        }),
        ...[
          ['/ai-agent', 'PP Info Desk Agent', lang === 'en' ? 'No' : '否'],
          ['/ai-agent/chat/:sessionId', lang === 'en' ? 'Chat Conversation' : '聊天对话', lang === 'en' ? 'No' : '否'],
          ['/editing-tool', lang === 'en' ? 'Editing Tool' : '编辑工具', lang === 'en' ? 'No' : '否'],
          ['/pp-documents-agent', 'PP Documents Agent', lang === 'en' ? 'Yes' : '是'],
          ['/pp-documents-agent/chat/:sessionId', lang === 'en' ? 'Documents Chat' : '文档聊天', lang === 'en' ? 'Yes' : '是'],
          ['/translate', lang === 'en' ? 'Translation' : '翻译', lang === 'en' ? 'No' : '否'],
          ['/login', lang === 'en' ? 'Login' : '登录', lang === 'en' ? 'No' : '否'],
          ['/register', lang === 'en' ? 'Register' : '注册', lang === 'en' ? 'No' : '否'],
          ['/disclaimer', lang === 'en' ? 'Disclaimer' : '免责声明', lang === 'en' ? 'No' : '否'],
          ['/**', '404 Error', lang === 'en' ? 'No' : '否'],
        ].map((row, i) =>
          new TableRow({
            children: row.map(val =>
              new TableCell({
                shading: i % 2 === 0 ? { type: ShadingType.SOLID, color: COLORS.lightBg } : undefined,
                borders: cellBorder,
                children: [new Paragraph({ children: [new TextRun({ text: val, size: 20, font: 'Calibri' })] })],
              })
            ),
          })
        ),
      ],
    }),
  );

  // ===== 3. Test Results =====
  sections.push(
    new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 400, after: 200 }, children: [new TextRun({ text: t.testResults, bold: true, color: COLORS.primary })] }),

    // 3.1 Summary
    new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 300, after: 150 }, children: [new TextRun({ text: t.resultsSummary, bold: true, color: COLORS.secondary })] }),
    new Table({
      width: { size: 60, type: WidthType.PERCENTAGE },
      rows: [
        [t.total, String(totalTests)],
        [t.passed, `${totalPassed} (${totalTests ? Math.round(totalPassed / totalTests * 100) : 0}%)`],
        [t.failed, `${totalFailed} (${totalTests ? Math.round(totalFailed / totalTests * 100) : 0}%)`],
        [t.skipped, `${totalSkipped}`],
        [t.duration, formatDuration(totalDuration)],
      ].map(([label, value], i) =>
        new TableRow({
          children: [
            new TableCell({
              shading: { type: ShadingType.SOLID, color: COLORS.headerBg },
              borders: cellBorder,
              children: [new Paragraph({ children: [new TextRun({ text: label, bold: true, size: 22, font: 'Calibri' })] })],
            }),
            new TableCell({
              borders: cellBorder,
              children: [new Paragraph({ children: [new TextRun({
                text: value,
                size: 22,
                font: 'Calibri',
                bold: true,
                color: i === 1 ? COLORS.passGreen : i === 2 ? COLORS.failRed : COLORS.black,
              })] })],
            }),
          ],
        })
      ),
    }),
  );

  // 3.2 Detailed results per suite
  sections.push(
    new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 300, after: 150 }, children: [new TextRun({ text: t.detailedResults, bold: true, color: COLORS.secondary })] }),
  );

  for (const suite of suites) {
    sections.push(
      new Paragraph({ heading: HeadingLevel.HEADING_3, spacing: { before: 250, after: 100 }, children: [new TextRun({ text: suite.title, bold: true, color: COLORS.accent })] }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            tableHeader: true,
            children: [t.testName, t.status, t.durationMs].map(h =>
              new TableCell({
                shading: { type: ShadingType.SOLID, color: COLORS.secondary },
                borders: cellBorder,
                children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, size: 20, color: COLORS.white, font: 'Calibri' })] })],
              })
            ),
          }),
          ...suite.tests.map((test, i) =>
            new TableRow({
              children: [
                new TableCell({
                  shading: i % 2 === 0 ? { type: ShadingType.SOLID, color: COLORS.lightBg } : undefined,
                  borders: cellBorder,
                  children: [new Paragraph({ children: [new TextRun({ text: test.title, size: 20, font: 'Calibri' })] })],
                }),
                new TableCell({
                  shading: i % 2 === 0 ? { type: ShadingType.SOLID, color: COLORS.lightBg } : undefined,
                  borders: cellBorder,
                  children: [new Paragraph({ children: [new TextRun({ text: statusText(test.status, lang), size: 20, font: 'Calibri', bold: true, color: statusColor(test.status) })] })],
                }),
                new TableCell({
                  shading: i % 2 === 0 ? { type: ShadingType.SOLID, color: COLORS.lightBg } : undefined,
                  borders: cellBorder,
                  children: [new Paragraph({ children: [new TextRun({ text: formatDuration(test.duration), size: 20, font: 'Calibri' })] })],
                }),
              ],
            })
          ),
        ],
      }),
    );

    // Show errors for failed tests
    const failedTests = suite.tests.filter(t => t.status === 'failed' && t.errors?.length);
    if (failedTests.length > 0) {
      sections.push(
        new Paragraph({ spacing: { before: 100, after: 50 }, children: [new TextRun({ text: t.errorDetails + ':', bold: true, size: 20, color: COLORS.failRed, font: 'Calibri' })] }),
      );
      for (const ft of failedTests) {
        sections.push(
          new Paragraph({
            spacing: { after: 50 },
            bullet: { level: 0 },
            children: [
              new TextRun({ text: ft.title + ': ', bold: true, size: 18, font: 'Consolas' }),
              new TextRun({ text: (ft.errors?.[0] || '').substring(0, 500), size: 18, font: 'Consolas', color: COLORS.failRed }),
            ],
          }),
        );
      }
    }
  }

  // ===== 4. Conclusion =====
  sections.push(
    new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 400, after: 200 }, children: [new TextRun({ text: t.conclusion, bold: true, color: COLORS.primary })] }),
    new Paragraph({ spacing: { after: 200 }, children: [new TextRun({ text: t.conclusionContent, size: 22, font: 'Calibri' })] }),
  );
  for (const rec of t.recommendations) {
    sections.push(
      new Paragraph({
        spacing: { after: 50 },
        bullet: { level: 0 },
        children: [new TextRun({ text: rec, size: 22, font: 'Calibri' })],
      }),
    );
  }

  // ===== 5. Appendix =====
  sections.push(
    new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 400, after: 200 }, children: [new TextRun({ text: t.appendix, bold: true, color: COLORS.primary })] }),
    new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 300, after: 150 }, children: [new TextRun({ text: t.appendixA, bold: true, color: COLORS.secondary })] }),
    new Table({
      width: { size: 60, type: WidthType.PERCENTAGE },
      rows: [
        [lang === 'en' ? 'Framework' : '框架', 'Playwright v1.63.0'],
        [lang === 'en' ? 'Language' : '语言', 'TypeScript 5.7'],
        [lang === 'en' ? 'Browser' : '浏览器', 'Microsoft Edge (Chromium)'],
        [lang === 'en' ? 'OS' : '操作系统', 'Windows'],
        ['Node.js', 'v24.14.1'],
        [lang === 'en' ? 'Execution Mode' : '执行模式', lang === 'en' ? 'Sequential (1 worker)' : '顺序执行（1 worker）'],
      ].map(([label, value]) =>
        new TableRow({
          children: [
            new TableCell({
              shading: { type: ShadingType.SOLID, color: COLORS.headerBg },
              borders: cellBorder,
              children: [new Paragraph({ children: [new TextRun({ text: label, bold: true, size: 20, font: 'Calibri' })] })],
            }),
            new TableCell({
              borders: cellBorder,
              children: [new Paragraph({ children: [new TextRun({ text: value, size: 20, font: 'Calibri' })] })],
            }),
          ],
        })
      ),
    }),

    new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 300, after: 150 }, children: [new TextRun({ text: t.appendixB, bold: true, color: COLORS.secondary })] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          tableHeader: true,
          children: [lang === 'en' ? 'File' : '文件', lang === 'en' ? 'Description' : '描述'].map(h =>
            new TableCell({
              shading: { type: ShadingType.SOLID, color: COLORS.primary },
              borders: cellBorder,
              children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, size: 20, color: COLORS.white, font: 'Calibri' })] })],
            })
          ),
        }),
        ...[
          ['01-page-loading.spec.ts', lang === 'en' ? 'Page load and rendering tests' : '页面加载与渲染测试'],
          ['02-navigation.spec.ts', lang === 'en' ? 'Sidebar navigation tests' : '侧边栏导航测试'],
          ['03-auth.spec.ts', lang === 'en' ? 'Authentication flow tests' : '认证流程测试'],
          ['04-info-desk.spec.ts', lang === 'en' ? 'Info Desk Agent tests' : 'Info Desk Agent 测试'],
          ['05-chat.spec.ts', lang === 'en' ? 'Chat conversation tests' : '聊天对话测试'],
          ['06-pp-documents.spec.ts', lang === 'en' ? 'PP Documents Agent tests' : 'PP 文档 Agent 测试'],
          ['07-editing-tool.spec.ts', lang === 'en' ? 'Editing tool tests' : '编辑工具测试'],
          ['08-translate.spec.ts', lang === 'en' ? 'Translation tool tests' : '翻译工具测试'],
          ['09-feedback.spec.ts', lang === 'en' ? 'Feedback system tests' : '反馈系统测试'],
          ['10-responsive.spec.ts', lang === 'en' ? 'Responsive design tests' : '响应式设计测试'],
          ['11-accessibility.spec.ts', lang === 'en' ? 'Accessibility tests' : '可访问性测试'],
          ['12-error-handling.spec.ts', lang === 'en' ? 'Error handling tests' : '错误处理测试'],
          ['13-api-health.spec.ts', lang === 'en' ? 'API health check tests' : 'API 健康检查测试'],
        ].map((row, i) =>
          new TableRow({
            children: row.map(val =>
              new TableCell({
                shading: i % 2 === 0 ? { type: ShadingType.SOLID, color: COLORS.lightBg } : undefined,
                borders: cellBorder,
                children: [new Paragraph({ children: [new TextRun({ text: val, size: 20, font: 'Calibri' })] })],
              })
            ),
          })
        ),
      ],
    }),
  );

  // Build final document
  return new Document({
    creator: 'PPAssistant Automated Test Suite',
    title: t.title,
    description: t.subtitle,
    styles: {
      default: {
        document: {
          run: { font: 'Calibri', size: 22 },
        },
        heading1: {
          run: { font: 'Calibri', size: 36, bold: true, color: COLORS.primary },
          paragraph: { spacing: { before: 400, after: 200 } },
        },
        heading2: {
          run: { font: 'Calibri', size: 28, bold: true, color: COLORS.secondary },
          paragraph: { spacing: { before: 300, after: 150 } },
        },
        heading3: {
          run: { font: 'Calibri', size: 24, bold: true, color: COLORS.accent },
          paragraph: { spacing: { before: 250, after: 100 } },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [new TextRun({ text: t.title, size: 16, color: COLORS.secondary, italics: true, font: 'Calibri' })],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: lang === 'en' ? 'Page ' : '第 ', size: 16, font: 'Calibri' }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, font: 'Calibri' }),
                  new TextRun({ text: lang === 'en' ? ' of ' : ' / ', size: 16, font: 'Calibri' }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, font: 'Calibri' }),
                ],
              }),
            ],
          }),
        },
        children: sections,
      },
    ],
  });
}

// ---------- Main ----------
async function main() {
  const resultsPath = path.join(__dirname, '..', 'test-results', 'results.json');
  const reportsDir = path.join(__dirname, '..', 'reports');

  // Ensure reports directory exists
  if (!fs.existsSync(reportsDir)) {
    fs.mkdirSync(reportsDir, { recursive: true });
  }

  // Load test results
  let rawData: any = { suites: [] };
  if (fs.existsSync(resultsPath)) {
    console.log('📄 Loading test results from:', resultsPath);
    rawData = JSON.parse(fs.readFileSync(resultsPath, 'utf-8'));
  } else {
    console.log('⚠️  No test results found at:', resultsPath);
    console.log('   Generating report with empty results. Run tests first with: npx playwright test');
  }

  const suites = parseResults(rawData);
  console.log(`📊 Parsed ${suites.length} test suites with ${suites.reduce((s, su) => s + su.tests.length, 0)} total tests.`);

  // Generate English report
  console.log('\n📝 Generating English report...');
  const enDoc = buildDocument('en', suites);
  const enBuffer = await Packer.toBuffer(enDoc);
  const enPath = path.join(reportsDir, 'PPAssistant_Test_Report_EN.docx');
  fs.writeFileSync(enPath, enBuffer);
  console.log('   ✅ Saved:', enPath);

  // Generate Chinese report
  console.log('📝 Generating Chinese report...');
  const cnDoc = buildDocument('cn', suites);
  const cnBuffer = await Packer.toBuffer(cnDoc);
  const cnPath = path.join(reportsDir, 'PPAssistant_Test_Report_CN.docx');
  fs.writeFileSync(cnPath, cnBuffer);
  console.log('   ✅ Saved:', cnPath);

  console.log('\n🎉 Reports generated successfully!');
}

main().catch((err) => {
  console.error('❌ Report generation failed:', err);
  process.exit(1);
});
