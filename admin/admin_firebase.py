"""Firebase initialization for the independent admin backend."""
import logging
import os
from pathlib import Path
import threading

import firebase_admin
from firebase_admin import credentials
from dotenv import load_dotenv

# Resolve .env next to this module, independent of the launch directory.
load_dotenv(Path(__file__).resolve().parent / '.env', override=False)
_lock = threading.Lock()
log = logging.getLogger(__name__)


def get_firebase_app():
    with _lock:
        try:
            return firebase_admin.get_app()
        except ValueError:
            pass
        configured = os.getenv('GOOGLE_APPLICATION_CREDENTIALS', '').strip()
        path = Path(configured).expanduser() if configured else None
        local_path = Path(__file__).resolve().parent / 'firebase-service-account.json'
        if not configured and local_path.is_file():
            path = local_path
        if path and not path.is_absolute():
            path = Path(__file__).resolve().parent / path
        render_path = Path('/etc/secrets/service-account.json')
        if path is None and render_path.is_file():
            path = render_path
        if path and not path.is_file() and local_path.is_file():
            path = local_path
        if path and not path.is_file():
            raise RuntimeError('Không tìm thấy file GOOGLE_APPLICATION_CREDENTIALS đã cấu hình.')
        credential = credentials.Certificate(str(path)) if path else credentials.ApplicationDefault()
        project = os.getenv('FIREBASE_PROJECT_ID', '').strip()
        options = {'projectId': project} if project else None
        if project and getattr(credential, 'project_id', None) and credential.project_id != project:
            raise RuntimeError('Firebase project không khớp credential.')
        app = firebase_admin.initialize_app(credential, options=options)
        log.info('Admin Firebase initialized: project=%s', app.project_id)
        return app
