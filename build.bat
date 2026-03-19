@echo off
chcp 65001 >nul 2>&1
echo ========================================
echo SOP Search System - Build Script
echo ========================================
echo.

:: Set working directory
set SCRIPT_DIR=%~dp0
cd /d "%SCRIPT_DIR%"

:: Step 1: Build Python backend
echo [1/3] Building Python backend...
cd /d "%SCRIPT_DIR%backend"
if not exist "config.json" (
    echo WARNING: config.json not found
    echo Please copy config.example.json to config.json and configure API key
    pause
    exit /b 1
)

:: Check PyInstaller
python -m PyInstaller --version >nul 2>&1
if errorlevel 1 (
    echo Installing PyInstaller...
    pip install pyinstaller
)

:: Clean previous build outputs
echo Cleaning previous build outputs...
if exist "dist\sop_backend" (
    echo Removing dist\sop_backend...
    rd /s /q "dist\sop_backend"
)
if exist "build\sop_backend" (
    echo Removing build\sop_backend...
    rd /s /q "build\sop_backend"
)

:: Run PyInstaller
echo Running PyInstaller...
pyinstaller sop_backend.spec
if errorlevel 1 (
    echo ERROR: Python backend build failed
    pause
    exit /b 1
)

echo Python backend built: backend\dist\sop_backend.exe
echo.

:: Step 2: Build React frontend
echo [2/3] Building React frontend...
cd /d "%SCRIPT_DIR%frontend"

:: Check node_modules
if not exist "node_modules" (
    echo Installing dependencies...
    npm install
)

:: Build React
echo Building React app...
call npm run build
if errorlevel 1 (
    echo ERROR: React build failed
    pause
    exit /b 1
)

echo React frontend built
echo.

:: Step 3: Build Electron with electron-builder
echo [3/3] Building Electron app...
call npm run electron-build
if errorlevel 1 (
    echo ERROR: Electron build failed
    pause
    exit /b 1
)

echo.
echo ========================================
echo Build Complete!
echo Output: frontend\dist
echo ========================================
echo.

:: Open output directory
explorer "%SCRIPT_DIR%frontend\dist"

pause