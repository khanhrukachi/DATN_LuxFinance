"""Isolated backend tests. No production Firebase connections."""
import copy
import unittest
from types import SimpleNamespace
from unittest.mock import patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
import admin_router as module


class Snapshot:
    def __init__(self, key, data):
        self.id = key
        self.exists = data is not None
        self._data = copy.deepcopy(data)
    def to_dict(self):
        return copy.deepcopy(self._data)


class Ref:
    def __init__(self, store, path): self.store, self.path = store, path
    def get(self, **kwargs): return Snapshot(self.path[-1], self.store.get(self.path))
    def set(self, value): self.store[self.path] = copy.deepcopy(value)
    def update(self, value):
        if self.path not in self.store: raise RuntimeError('missing')
        for key, val in value.items():
            if '.' in key:
                root, child = key.split('.', 1)
                self.store[self.path][root][child] = val
            else: self.store[self.path][key] = val
    def collection(self, name): return Collection(self.store, self.path + (name,))


class Collection:
    counter = 0
    def __init__(self, store, path): self.store, self.path = store, path
    def document(self, key=None):
        Collection.counter += 1
        return Ref(self.store, self.path + (key or f'generated-{Collection.counter}',))


class Transaction:
    def update(self, ref, value): ref.update(value)
    def create(self, ref, value):
        if ref.get().exists: raise RuntimeError('already exists')
        ref.set(value)


class Database:
    def __init__(self, store): self.store = store
    def collection(self, name): return Collection(self.store, (name,))
    def transaction(self): return Transaction()
    def get_all(self, refs): return [ref.get() for ref in refs]


class AdminTests(unittest.TestCase):
    def setUp(self):
        self.store = {('info','u1'): {'name':'Original'}, ('users','admin'): {'role':'admin','isActive':True},
                      ('spending','t1'): {'money':-20000,'note':'Before','location':''}}
        self.actor={'uid':'admin','email':'admin@example.test'}
        self.app=FastAPI()
        self.app.include_router(module.router)
        self.app.dependency_overrides[module.admin]=lambda:self.actor
        self.client=TestClient(self.app)
        self.patches=[patch.object(module,'firebase_app',return_value=object()),
                      patch.object(module,'db',return_value=Database(self.store)),
                      patch.object(module,'transactional',side_effect=lambda fn:fn)]
        for item in self.patches: item.start()
        self.addCleanup(lambda:[item.stop() for item in self.patches])

    def test_missing_auth_rejected(self):
        self.app.dependency_overrides.clear()
        self.assertEqual(self.client.get('/api/v1/admin/status').status_code,401)

    def test_role_revocation_wins_over_claim(self):
        self.store[('users','admin')]['isActive']=False
        with patch.object(module.auth,'verify_id_token',return_value={**self.actor,'admin':True}):
            with self.assertRaises(module.HTTPException) as err:
                module.admin(SimpleNamespace(scheme='Bearer',credentials='token'))
        self.assertEqual(err.exception.status_code,403)

    def test_non_admin_denied(self):
        with patch.object(module.auth,'verify_id_token',return_value={'uid':'plain'}):
            with self.assertRaises(module.HTTPException) as err:
                module.admin(SimpleNamespace(scheme='Bearer',credentials='token'))
        self.assertEqual(err.exception.status_code,403)

    def test_self_lock_rejected(self):
        self.assertEqual(self.client.patch('/api/v1/admin/users/admin/status',json={'disabled':True}).status_code,409)

    def test_admin_target_protected(self):
        with patch.object(module.auth,'get_user',return_value=SimpleNamespace(custom_claims={'admin':True},disabled=False)):
            result=self.client.patch('/api/v1/admin/users/other/status',json={'disabled':True})
        self.assertEqual(result.status_code,409)

    def test_lock_revokes_token_and_logs(self):
        with patch.object(module.auth,'get_user',return_value=SimpleNamespace(custom_claims={},disabled=False)), \
             patch.object(module.auth,'update_user') as update, patch.object(module.auth,'revoke_refresh_tokens') as revoke:
            result=self.client.patch('/api/v1/admin/users/u1/status',json={'disabled':True})
        self.assertEqual(result.status_code,200)
        update.assert_called_once_with('u1',disabled=True)
        revoke.assert_called_once_with('u1')
        logs=[v for k,v in self.store.items() if k[0]=='admin_audit_logs']
        self.assertEqual(logs[0]['details']['status'],'completed')

    def test_profile_update_has_before_after_audit(self):
        result=self.client.patch('/api/v1/admin/users/u1/profile',json={'name':'New','job':'Dev','currentAddress':'HCM'})
        self.assertEqual(result.status_code,200)
        self.assertEqual(self.store[('info','u1')]['name'],'New')
        logs=[v for k,v in self.store.items() if k[0]=='admin_audit_logs']
        self.assertEqual(logs[0]['details']['before']['name'],'Original')
        self.assertEqual(logs[0]['details']['after']['name'],'New')

    def test_note_patch_keeps_amount(self):
        result=self.client.patch('/api/v1/admin/transactions/t1',json={'note':'After','location':'HCM'})
        self.assertEqual(result.status_code,200)
        self.assertEqual(self.store[('spending','t1')]['money'],-20000)
        self.assertEqual(self.store[('spending','t1')]['note'],'After')

    def test_missing_profile_returns_404(self):
        self.assertEqual(self.client.patch('/api/v1/admin/users/missing/profile',json={'name':'New','job':'','currentAddress':''}).status_code,404)

    def test_notification_retry_deduplicated(self):
        body={'id':'fe0820a6-2f1c-4de7-9cce-58f9ba41609a','title':'Title','body':'Message','recipients':['u1','u1']}
        for _ in range(2): self.assertEqual(self.client.post('/api/v1/admin/notifications',json=body).status_code,200)
        self.assertEqual(len([k for k in self.store if len(k)==4 and k[2]=='notifications']),1)
        self.assertEqual(len([k for k in self.store if k[0]=='admin_audit_logs']),1)
        body['body']='Different'
        self.assertEqual(self.client.post('/api/v1/admin/notifications',json=body).status_code,409)

    def test_notification_rejects_invalid_audience_and_blank_text(self):
        body={'id':'fe0820a6-2f1c-4de7-9cce-58f9ba41609a','title':'Title','body':'Message','recipients':['missing']}
        self.assertEqual(self.client.post('/api/v1/admin/notifications',json=body).status_code,422)
        body['recipients']=['u1'];body['title']='  '
        self.assertEqual(self.client.post('/api/v1/admin/notifications',json=body).status_code,422)
        body['title']='Title';body['recipients']=[str(i) for i in range(201)]
        self.assertEqual(self.client.post('/api/v1/admin/notifications',json=body).status_code,422)


if __name__=='__main__': unittest.main()
