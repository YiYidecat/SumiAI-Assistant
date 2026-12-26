"""用户反馈提交端点"""

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.db import crud
from app.db.models import User
from app.dependencies import get_current_user_optional, get_db, get_redis
from app.rate_limit import check_rate_limit, get_client_ip
from app.schemas.feedback import FeedbackCreateRequest, FeedbackResponse

router = APIRouter(prefix="/feedback", tags=["Feedback"])
settings = get_settings()


@router.post("", response_model=FeedbackResponse, status_code=status.HTTP_201_CREATED)
async def create_feedback(
    payload: FeedbackCreateRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    redis=Depends(get_redis),
    current_user: User | None = Depends(get_current_user_optional),
):
    """提交侧边栏用户反馈（游客或登录用户均可，按客户端 IP 限流）"""
    client_ip = get_client_ip(request)
    await check_rate_limit(
        redis,
        key=f"feedback:{client_ip}",
        limit=settings.feedback_rate_limit_max,
        window_seconds=settings.feedback_rate_limit_window_seconds,
    )

    user_agent = request.headers.get("user-agent", "")[:500] or None
    feedback = await crud.create_feedback(
        db,
        user_id=current_user.id if current_user else None,
        tags=payload.tags,
        text=payload.text,
        page=payload.page,
        user_agent=user_agent,
    )
    return FeedbackResponse(id=feedback.id, created_at=feedback.created_at)
