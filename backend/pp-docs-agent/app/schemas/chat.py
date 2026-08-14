"""Chat 相关的 Pydantic 模型（请求体/响应体）"""

from datetime import datetime

from pydantic import BaseModel, Field


class CreateSessionRequest(BaseModel):
    """创建会话请求"""
    first_question: str = Field(..., min_length=1, description="用户的第一个问题，用于生成会话标题")


class SendMessageRequest(BaseModel):
    """发送消息请求"""
    content: str = Field(..., min_length=1, description="用户消息内容")
    category: str | None = Field(default=None, description="文档分类过滤（resolutions/contributions/constitution/convention）")


class MessageResponse(BaseModel):
    """消息响应"""
    id: str = Field(..., description="消息唯一 ID")
    content: str = Field(..., description="消息内容")
    type: str = Field(..., description="消息类型：user 或 assistant")
    timestamp: datetime = Field(..., description="消息创建时间")

    class Config:
        from_attributes = True


class SessionResponse(BaseModel):
    """会话响应"""
    id: str = Field(..., description="会话唯一 ID")
    title: str = Field(..., description="会话标题")
    messages: list[MessageResponse] = Field(default_factory=list, description="消息列表")
    createdAt: datetime = Field(..., description="创建时间")
    updatedAt: datetime = Field(..., description="最后更新时间")

    class Config:
        from_attributes = True


class StreamChunk(BaseModel):
    """SSE 流式响应 chunk — 对齐前端 StreamResponse 接口"""
    id: str = Field(..., description="消息唯一 ID")
    content: str = Field(..., description="本次 chunk 的文本")
    done: bool = Field(..., description="是否已结束")
    error: str | None = Field(default=None, description="错误信息")
