@echo off
REM One-click launcher for the Shopify Product Lister UI.
cd /d "%~dp0"
".venv\Scripts\python.exe" -m streamlit run app.py
