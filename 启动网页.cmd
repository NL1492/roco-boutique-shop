@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动《洛克王国：世界》魔法学院补给广场 3D 展示网页...
start "" http://127.0.0.1:8788/
python server.py
pause
