"""阶段 0 上线前整改：CORS 环境变量化与生产环境关闭 API 文档站"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import Settings
from app.main import create_app

STRONG_SECRET = "s" * 32
DOC_PATHS = {"/docs", "/redoc", "/openapi.json"}


def _route_paths(app: FastAPI) -> set[str]:
    return {r.path for r in app.routes if hasattr(r, "path")}


def _cors_kwargs(app: FastAPI) -> dict:
    for mw in app.user_middleware:
        if mw.cls is CORSMiddleware:
            return mw.kwargs
    raise AssertionError("CORSMiddleware 未挂载")


class TestCorsOriginsSetting:
    def test_default_origin_is_local_angular(self):
        s = Settings(_env_file=None, app_env="dev", jwt_secret_key=STRONG_SECRET)
        assert s.cors_origin_list == ["http://localhost:4200"]

    def test_comma_separated_origins_strip_blanks_and_spaces(self):
        s = Settings(
            _env_file=None,
            app_env="dev",
            jwt_secret_key=STRONG_SECRET,
            cors_origins=" https://a.example.com , http://localhost:4200 ,, ",
        )
        assert s.cors_origin_list == ["https://a.example.com", "http://localhost:4200"]

    def test_cors_origins_env_var_is_loaded(self, monkeypatch):
        monkeypatch.setenv("CORS_ORIGINS", "https://prod.example.com,https://www.example.com")
        s = Settings(_env_file=None, app_env="production", debug=False, jwt_secret_key=STRONG_SECRET)
        assert s.cors_origin_list == ["https://prod.example.com", "https://www.example.com"]


class TestAppDocsAndCors:
    def test_dev_mode_enables_docs_and_local_cors(self):
        s = Settings(_env_file=None, app_env="dev", debug=False, jwt_secret_key=STRONG_SECRET)
        app = create_app(s)
        assert DOC_PATHS.issubset(_route_paths(app))
        assert (app.docs_url, app.redoc_url, app.openapi_url) == ("/docs", "/redoc", "/openapi.json")
        cors = _cors_kwargs(app)
        assert cors["allow_origins"] == ["http://localhost:4200"]
        assert cors["allow_credentials"] is True

    def test_production_mode_disables_docs_and_uses_cors_env(self):
        s = Settings(
            _env_file=None,
            app_env="production",
            debug=False,
            jwt_secret_key=STRONG_SECRET,
            cors_origins="https://app.example.com",
        )
        app = create_app(s)
        assert not s.is_dev_mode
        assert DOC_PATHS.isdisjoint(_route_paths(app))
        assert (app.docs_url, app.redoc_url, app.openapi_url) == (None, None, None)
        assert _cors_kwargs(app)["allow_origins"] == ["https://app.example.com"]
