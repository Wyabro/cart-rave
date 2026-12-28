@echo off
setlocal
pushd "%~dp0..\.." || exit /b 1
echo Cart Clash - local QA
choice /C 2468 /N /M "Hours to run [2, 4, 6, 8]? "
if errorlevel 5 exit /b 1
if not errorlevel 1 exit /b 1
set /a hours=%errorlevel%*2 >nul
echo Starting %hours% hours of tests.
echo Keep this window open and the PC awake. Codex can be closed.
call npm.cmd run overnight -- --hours %hours%
set "result=%errorlevel%"
popd
pause
exit /b %result%
