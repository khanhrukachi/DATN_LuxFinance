"""Single-command Admin API and isolated web frontend."""
import os
import logging
from pathlib import Path
from admin_firebase import get_firebase_app
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from admin_router import router

app = FastAPI(title='LuxFinance Admin API', version='2.0')
origins = [v.strip() for v in os.getenv('ADMIN_ALLOWED_ORIGINS', 'http://localhost:5500,http://127.0.0.1:5500').split(',') if v.strip() and v.strip() != '*']
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=False,
                   allow_methods=['GET','PATCH','POST'], allow_headers=['Authorization','Content-Type'])
app.include_router(router)

@app.get('/health')
def health():
    try:
        get_firebase_app()
        return {'status':'ready','credentialInitialized':True}
    except Exception:
        return JSONResponse(status_code=503,content={'status':'configuration_required','credentialInitialized':False})

@app.exception_handler(Exception)
async def internal_error(request: Request, exc: Exception):
    logging.getLogger(__name__).error('Admin API error: %s',type(exc).__name__)
    return JSONResponse(status_code=503,content={'detail':'Không thể xử lý yêu cầu. Kiểm tra log backend quản trị.'})

@app.middleware('http')
async def security_headers(request, call_next):
    response=await call_next(request)
    response.headers['X-Content-Type-Options']='nosniff'
    response.headers['X-Frame-Options']='DENY'
    response.headers['Referrer-Policy']='no-referrer'
    response.headers['Cache-Control']='no-store'
    return response

# Only web/ is exposed. Never mount the project directory or credential folder.
app.mount('/', StaticFiles(directory=Path(__file__).resolve().parent/'web', html=True), name='web')
