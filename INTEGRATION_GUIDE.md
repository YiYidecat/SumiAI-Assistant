# ITU AI Platform — Frontend ↔ Backend Interface Contract

> 本文档描述**当前实际生效**的前后端接口契约。
> 生效的数据适配器是 `ChatRealApiService`（`src/app/services/chat-real-api.service.ts`），
> 在 `src/main.ts` 通过 `{ provide: ChatApiService, useExisting: ChatRealApiService }` 绑定。
> 旧的 `ChatMockService` 仅为开发回退保留，不再是默认实现。

---

## 1. 架构概要

- **视图层**：Angular 18 Standalone Components + Signals。
- **服务层**：`ChatApiService` 抽象（`src/app/services/chat-api.service.ts`）声明五个方法：`createSession` / `sendMessage` / `getSession` / `getAllSessions` / `deleteSession`。
- **生效适配器**：`ChatRealApiService` —— REST 走 Angular `HttpClient`（自动经过 `authInterceptor`），SSE 流走原生 `fetch` + `ReadableStream`（因为 `EventSource` 不支持 POST 请求体）。
- **认证**：`authInterceptor` 从 `localStorage`（key: `itu_access_token`）读取 JWT 附加到所有 HttpClient 请求。**注意**：SSE 的 `fetch()` 绕过 interceptor，需直接读 `localStorage` 手动附加 `Authorization` 头（现有代码已如此处理，新增流式端点时务必复制此模式）。
- **开发代理**：`proxy.conf.json` 将 `/api` 代理到 `http://localhost:8001`（后端 uvicorn 端口）。

## 2. 端点契约（Base: `/api/v1/pp-docs`）

| 方法 | 端点 | 说明 |
|---|---|---|
| POST | `/sessions` | Body `{first_question}` → 创建会话，返回含真实 UUID 的 session |
| GET | `/sessions` | 全部历史会话列表 |
| GET | `/sessions/{id}` | 单个会话（含消息列表，用于刷新后恢复） |
| DELETE | `/sessions/{id}` | 删除会话 |
| POST | `/sessions/{id}/messages/stream` | **SSE 流式问答**，见 §3 |
| POST | `/sessions/{id}/files` | multipart 文件上传（`file` 字段），服务端解析后按会话缓存 |
| POST | `/auth/register` / `/auth/login` | 注册 / 登录 → JWT；另有 `/auth/me` 校验 token |

## 3. SSE 流式协议（`POST /sessions/{id}/messages/stream`）

请求体：

```json
{ "content": "用户问题", "category": "resolutions | contributions | constitution | convention | null" }
```

- `category` 可选；不传 = 全库检索（PP Info Desk Agent），传值 = 分类过滤检索（PP Documents Agent）。
- 响应为 `text/event-stream`，每行格式 `data: {json}\n\n`。前端按行缓冲解析（保留行尾不完整片段）。

每个 chunk 的 JSON 结构：

```typescript
interface StreamResponse {
  id: string;        // 消息 ID
  content: string;   // 增量文本（追加到气泡）
  done: boolean;     // 流结束哨兵
  error?: string;    // 错误信息
  sources?: any[];   // RAG 模式：最终 chunk 携带引用文献（SourceDocument）
}
```

- RAG 命中时，最后一个 chunk 的 `sources` 包含引用卡片数据（决议全称、分类徽章、源文件、相似度、面包屑 `section_path`），前端据此渲染 "References & Cited Documents"。
- HTTP 非 2xx 时，前端 emit `{done: true, error: "HTTP <status>"}` 终止流。

## 4. 后端变更注意事项

1. **不要改动 chunk JSON 的字段名**（`id/content/done/error/sources`）——`chat-conversation` 组件与 `ChatRealApiService` 解析逻辑均按此消费；需要扩展时新增字段而非改名。
2. **SSE 端点必须支持 POST + Bearer 鉴权**（`EventSource` 无法满足，前端固定使用 fetch）。
3. 新增需要鉴权的流式端点时，复制 `sendMessage` 中的手动 token 附加模式。
4. 后端路由注册见 `backend/pp-docs-agent/app/api/router.py`；本地联调直接看 Swagger UI：`http://localhost:8001/docs`。
