@echo off
setlocal
cd /d "%~dp0backend\pp-docs-agent"
if not exist ".venv\Scripts\python.exe" (
  echo [ERROR] backend\pp-docs-agent\.venv\Scripts\python.exe not found.
  pause
  exit /b 1
)
set "PYTHONUTF8=1"
set "HF_HUB_OFFLINE=1"
set "TRANSFORMERS_OFFLINE=1"
echo Starting YiYiCat local model inference service (Tailscale IP only, token auth)...
".venv\Scripts\python.exe" -m scripts.local_inference_server %*
echo.
echo Inference server stopped.
pause
