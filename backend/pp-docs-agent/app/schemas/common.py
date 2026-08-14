"""通用响应模型"""

from pydantic import BaseModel, Field


class SuccessResponse(BaseModel):
    """通用成功响应"""
    message: str = Field(..., description="响应消息")
    success: bool = Field(default=True)


class ErrorResponse(BaseModel):
    """通用错误响应"""
    detail: str = Field(..., description="错误详情")
