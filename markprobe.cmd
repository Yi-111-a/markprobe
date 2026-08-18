@echo off
set ROOT=%~dp0
if exist "%ROOT%dist\packages\cli\src\index.js" (
  node "%ROOT%dist\packages\cli\src\index.js" %*
) else (
  node --no-warnings --experimental-strip-types "%ROOT%packages\cli\src\index.ts" %*
)
