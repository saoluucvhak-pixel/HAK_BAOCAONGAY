@echo off
chcp 65001 >nul
title HAK Bao cao ngay - Bo nghiem thu Windows
echo.
echo  HAK Bao cao ngay 2.7.1 - Bo nghiem thu Windows (chay tai may cua ban)
echo  Cong cu KHONG tat Windows Defender/SmartScreen/UAC, KHONG gui du lieu di dau.
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0RUN_QA.ps1"
echo.
pause
