"""Standalone launcher. For existing FastAPI projects, include admin_router.router only."""
import os
import logging
from admin_firebase import get_firebase_app
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from admin_router import router

get_firebase_app()
app = FastAPI(title='LuxFinance Admin API')
origins = [v.strip() for v in os.getenv('ADMIN_ALLOWED_ORIGINS', 'http://localhost:5500,http://127.0.0.1:5500').split(',') if v.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins,
    allow_credentials=False, allow_methods=['GET', 'PATCH', 'POST'],
    allow_headers=['Authorization', 'Content-Type'])
app.include_router(router)


@app.exception_handler(Exception)
async def internal_error(request: Request, exc: Exception):
    logging.getLogger(__name__).exception('Admin API failed: %s', request.url.path)
    return JSONResponse(status_code=503, content={'detail': 'Không thể xử lý yêu cầu. Kiểm tra log backend quản trị.'})
