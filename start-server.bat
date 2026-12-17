@echo off
title NEXUS // TECH Full-Stack Server
cd /d "%~dp0"

echo ============================================================
echo   NEXUS // TECH — Full-Stack TechShop Web Application
echo ============================================================

where php >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    echo [OK] Found PHP in PATH. Starting Full-Stack Server on http://localhost:8080 ...
    start "" "http://localhost:8080"
    php -S localhost:8080 backend/router.php
    goto :eof
)

if exist "C:\xampp\php\php.exe" (
    echo [OK] Found XAMPP PHP. Starting Full-Stack Server on http://localhost:8080 ...
    start "" "http://localhost:8080"
    "C:\xampp\php\php.exe" -S localhost:8080 backend/router.php
    goto :eof
)

where node >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    echo [OK] Found Node.js. Starting Full-Stack Server on http://localhost:8080 ...
    start "" "http://localhost:8080"
    node backend/server.js
    goto :eof
)

echo [INFO] Opening Storefront in Local DB Mode...
start "" "%~dp0index.html"
