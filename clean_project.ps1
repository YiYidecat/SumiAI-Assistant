# PP26 Packaging and Migration Cleanup Script (PowerShell)

Write-Host "==================================================" -ForegroundColor Cyan
Write-Host " Starting PP26 Project Packaging Cleanup..." -ForegroundColor Cyan
Write-Host "==================================================" -ForegroundColor Cyan

# 1. Clean Frontend Node dependencies and build caches
if (Test-Path "node_modules") {
    Write-Host "Deleting root node_modules..." -ForegroundColor Yellow
    Remove-Item -Path "node_modules" -Recurse -Force -ErrorAction SilentlyContinue
}

if (Test-Path ".angular") {
    Write-Host "Deleting .angular build cache..." -ForegroundColor Yellow
    Remove-Item -Path ".angular" -Recurse -Force -ErrorAction SilentlyContinue
}

if (Test-Path "dist") {
    Write-Host "Deleting dist build output..." -ForegroundColor Yellow
    Remove-Item -Path "dist" -Recurse -Force -ErrorAction SilentlyContinue
}

# 2. Clean Backend Python virtual environment and pycache
if (Test-Path "backend\pp-docs-agent\venv") {
    Write-Host "Deleting backend Python virtual environment (venv)..." -ForegroundColor Yellow
    Remove-Item -Path "backend\pp-docs-agent\venv" -Recurse -Force -ErrorAction SilentlyContinue
}

if (Test-Path "backend\pp-docs-agent\.pytest_cache") {
    Write-Host "Deleting backend pytest cache..." -ForegroundColor Yellow
    Remove-Item -Path "backend\pp-docs-agent\.pytest_cache" -Recurse -Force -ErrorAction SilentlyContinue
}

Get-ChildItem -Path "backend\pp-docs-agent" -Recurse -Filter "__pycache__" -Directory -ErrorAction SilentlyContinue | ForEach-Object {
    Write-Host "Deleting Python __pycache__: $($_.FullName)..." -ForegroundColor Yellow
    Remove-Item -Path $_.FullName -Recurse -Force -ErrorAction SilentlyContinue
}

# 3. Clean E2E Test subproject PP2026-test
if (Test-Path "PP2026-test\node_modules") {
    Write-Host "Deleting PP2026-test node_modules..." -ForegroundColor Yellow
    Remove-Item -Path "PP2026-test\node_modules" -Recurse -Force -ErrorAction SilentlyContinue
}

if (Test-Path "PP2026-test\test-results") {
    Write-Host "Deleting PP2026-test test-results..." -ForegroundColor Yellow
    Remove-Item -Path "PP2026-test\test-results" -Recurse -Force -ErrorAction SilentlyContinue
}

Get-ChildItem -Path "PP2026-test" -Filter "~$*.docx" -ErrorAction SilentlyContinue | ForEach-Object {
    Write-Host "Deleting Word lock file: $($_.FullName)..." -ForegroundColor Yellow
    Remove-Item -Path $_.FullName -Force -ErrorAction SilentlyContinue
}

Write-Host "==================================================" -ForegroundColor Green
Write-Host " Cleanup Complete! Project is ready to be zipped." -ForegroundColor Green
Write-Host "==================================================" -ForegroundColor Green
