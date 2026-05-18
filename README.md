# ITU AI Platform - Angular Frontend

一个基于 Angular 的 ITU AI 对话平台，提供现代化的聊天界面和文档处理功能。

## 项目特性

- 🎯 静态首页实现，基于 ITU AI 设计稿
- ⚡ 使用 Angular 18（最新稳定版）
- 🎨 Tailwind CSS 集成，采用 shadcn/ui 设计风格
- 🗂️ 清晰的组件化架构，便于后续扩展
- 📦 服务和类型定义分离，便于未来接入真实后端
- 🚀 支持 SSE 流式响应（已预留服务接口）

## 项目结构

```
src/
├── app/
│   ├── components/
│   │   ├── sidebar/              # 左侧导航栏
│   │   ├── chat-landing/         # 聊天首页
│   │   └── ui/                   # 基础 UI 组件
│   ├── services/
│   │   └── chat-mock.service.ts  # 聊天 Mock 服务
│   ├── types/
│   │   └── stream.types.ts       # TypeScript 类型定义
│   ├── app.component.ts          # 主应用组件
│   └── app.routes.ts             # 路由配置
├── main.ts                        # 应用入口
├── index.html                     # HTML 模板
└── styles.css                     # 全局样式
```

## 安装和运行

### 前置要求
- Node.js >= 18.0.0
- npm >= 9.0.0

### 安装依赖
```bash
npm install
```

### 开发模式运行
```bash
npm start
# 或
ng serve
```

应用将在 `http://localhost:4200` 启动。

### 生产构建
```bash
npm run build
# 或
ng build
```

构建输出将在 `dist/pp26` 目录。

## 使用的技术栈

- **框架**: Angular 18
- **样式**: Tailwind CSS + PostCSS
- **图标**: lucide-angular
- **状态管理**: Angular Signals
- **路由**: Angular Router
- **表单**: Angular Forms

## 页面结构

### 首页布局
- **左侧 Sidebar**
  - 品牌 Logo（ITU AI）
  - 导航菜单（AI Agent、Editing Tool、Resolution & Decisions mapping、Translate）
  - 底部链接和工具按钮

- **主区域**
  - 标题：Ask ITU AI what you are looking for?
  - 搜索框（含加号、输入框、麦克风、发送按钮）
  - 示例查询 Pills

## 后续扩展计划

1. **聊天功能**
   - 接入真实后端 API
   - 实现 SSE 流式响应处理
   - 消息历史管理

2. **编辑工具**
   - 文档编辑界面
   - 实时协作功能

3. **分辨率和决策映射**
   - 决策树可视化
   - 历史追踪

4. **翻译功能**
   - 多语言支持
   - 动态翻译界面

## 开发指南

### 添加新组件

```typescript
// 创建 standalone 组件
@Component({
  selector: 'app-my-component',
  standalone: true,
  imports: [CommonModule],
  template: `...`,
  styles: []
})
export class MyComponent {}
```

### 添加新服务

```typescript
// 创用依赖注入
@Injectable({
  providedIn: 'root'
})
export class MyService {
  // 服务代码
}
```

### 修改样式

- 全局样式：修改 `src/styles.css`
- Tailwind 配置：修改 `tailwind.config.js`
- 组件样式：使用 `styles` 数组或 `styleUrl`

## License

MIT
