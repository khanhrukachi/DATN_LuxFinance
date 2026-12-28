"""Read only the authenticated user's current wallet snapshot."""
from .chat_query_engine import valid_balance


def read_wallet_balance(uid, client=None):
    if not uid or '/' in uid:
        raise ValueError('Invalid UID')
    if client is None:
        from firebase_admin import firestore
        from app.security.firebase_auth import _firebase_app
        client = firestore.client(app=_firebase_app())
    data = client.collection('info').document(uid).get(timeout=10).to_dict() or {}
    value = data.get('money')
    return value if valid_balance(value) else None
