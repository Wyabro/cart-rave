@echo off
setlocal
pushd "%~dp0..\.." || exit /b 1
echo Cart Clash - 8 hour local QA
echo Keep this window open and the PC awake. Codex can be closed.
call npm.cmd run overnight
set "result=%errorlevel%"
popd
pause
exit /b %result%
