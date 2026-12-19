@echo off
cd /d "%~dp0"
set "PATH=%CD%\..\node-v22.22.0-win-x64;%PATH%"
node --env-file-if-exists=.env --import tsx backend/start.ts
