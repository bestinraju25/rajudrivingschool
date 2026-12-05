@echo off
setlocal
cd /d "%~dp0"
title BADGE MOCK TEST
start "" "%~dp0index.html"
echo.
echo BADGE MOCK TEST is opening in your default browser.
echo No Node.js, database, or Supabase setup is required.
echo Keep this folder together: index.html and offline.html must remain in the same folder.
echo.
pause
