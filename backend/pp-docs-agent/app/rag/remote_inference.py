"""远程推理（本地方案三）共享工具：URL 规范化、鉴权头与用户安全错误消息"""

PUBLIC_INFERENCE_ERROR_MESSAGE = (
    "The local inference service is currently offline or unreachable. "
    "Please make sure the demo model server on the local machine is running, then try again."
)


class RemoteInferenceError(RuntimeError):
    """可安全通过 SSE 返回给前端用户查看的推理异常（绝不携带内网 IP、URL 或 Token）"""


def normalize_inference_base_url(base_url: str) -> str:
    """去掉末尾斜杠与可选的 /v1 后缀，方便用户按 OpenAI 习惯填写地址"""
    base = (base_url or "").strip().rstrip("/")
    if base.endswith("/v1"):
        base = base[:-3]
    return base


def bearer_headers(api_key: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {api_key}"} if api_key else {}
