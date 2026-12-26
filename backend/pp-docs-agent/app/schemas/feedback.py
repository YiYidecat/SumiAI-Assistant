"""用户反馈相关的 Pydantic 模型"""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

MAX_FEEDBACK_TAGS = 20
MAX_FEEDBACK_TAG_LEN = 64


class FeedbackCreateRequest(BaseModel):
    """提交反馈请求：tags 与 text 至少一项非空"""

    tags: list[str] = Field(default_factory=list, max_length=MAX_FEEDBACK_TAGS)
    text: str = Field(default="", max_length=2000)
    page: str = Field(default="", max_length=255)

    @field_validator("tags", mode="before")
    @classmethod
    def _coerce_tags(cls, v):
        return [] if v is None else v

    @field_validator("tags")
    @classmethod
    def _clean_tags(cls, value: list[str]) -> list[str]:
        cleaned: list[str] = []
        for item in value:
            if not isinstance(item, str):
                raise ValueError("feedback tags must be strings")
            tag = item.strip()
            if len(tag) > MAX_FEEDBACK_TAG_LEN:
                raise ValueError(f"each tag must be at most {MAX_FEEDBACK_TAG_LEN} characters")
            if tag and tag not in cleaned:
                cleaned.append(tag)
        return cleaned

    @field_validator("text", mode="before")
    @classmethod
    def _strip_text(cls, v):
        return "" if v is None else (str(v).strip() if isinstance(v, str) else v)

    @field_validator("page", mode="before")
    @classmethod
    def _clean_page(cls, v):
        if v is None:
            return ""
        return str(v).strip()[:255]

    @model_validator(mode="after")
    def _require_content(self):
        if not self.tags and not self.text:
            raise ValueError("either tags or text must be provided")
        return self


class FeedbackResponse(BaseModel):
    """提交反馈成功响应"""

    id: UUID
    created_at: datetime
