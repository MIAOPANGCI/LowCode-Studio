@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title LowCode Studio 停止器

echo ============================================
echo   LowCode Studio 一键停止
echo ============================================
echo.

set PORT=3001
if exist "data\server.json" (
  for /f "tokens=*" %%p in ('node -e "try{process.stdout.write(String(require('./data/server.json').port||3001))}catch(e){process.stdout.write('3001')}"') do set PORT=%%p
)

echo 正在停止端口 %PORT% 上的服务...
set FOUND=0
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":%PORT%" ^| findstr "LISTENING"') do (
  set FOUND=1
  taskkill /f /pid %%a >nul 2>nul
)
if "%FOUND%"=="1" (
  echo 已停止。
) else (
  echo 没有找到正在运行的服务。
)
echo.
timeout /t 2 >nul
exit /b 0
