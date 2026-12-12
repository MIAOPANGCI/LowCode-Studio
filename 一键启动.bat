@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title LowCode Studio 启动器

echo ============================================
echo   LowCode Studio 一键启动
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 没有检测到 Node.js。
  echo 请先安装 Node.js 18 或更高版本：https://nodejs.org/
  echo.
  pause
  exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do set NODEVER=%%v
echo [1/3] Node.js %NODEVER%

set PORT=3001
if exist "data\server.json" (
  for /f "tokens=*" %%p in ('node -e "try{process.stdout.write(String(require('./data/server.json').port||3001))}catch(e){process.stdout.write('3001')}"') do set PORT=%%p
)
echo [2/3] 使用端口 %PORT%

netstat -ano | findstr ":%PORT%" | findstr "LISTENING" >nul
if not errorlevel 1 (
  echo [提示] 服务已经在运行，直接打开浏览器。
  start "" "http://127.0.0.1:%PORT%"
  echo.
  timeout /t 2 >nul
  exit /b 0
)

echo [3/3] 正在启动服务，请保持本窗口打开...
start "LowCode Studio 服务" cmd /k "cd /d "%~dp0" && node server\index.js"

set /a TRY=0
:wait
set /a TRY+=1
timeout /t 1 >nul
netstat -ano | findstr ":%PORT%" | findstr "LISTENING" >nul
if not errorlevel 1 goto ready
if %TRY% lss 20 goto wait
echo.
echo [提示] 20 秒内没有检测到服务，请查看另一个窗口里的报错。
pause
exit /b 1

:ready
echo.
echo 服务已就绪：http://127.0.0.1:%PORT%
start "" "http://127.0.0.1:%PORT%"
echo 关闭服务：双击「一键停止.bat」，或直接关掉「LowCode Studio 服务」窗口。
echo.
timeout /t 3 >nul
exit /b 0
