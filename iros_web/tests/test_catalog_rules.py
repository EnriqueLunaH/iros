"""Integration tests against local Firebase emulators only, never a cloud project."""
import json
import os
import unittest
import uuid
from urllib.request import Request, urlopen
from urllib.error import HTTPError


@unittest.skipUnless(os.getenv('FIRESTORE_EMULATOR_HOST') and os.getenv('FIREBASE_AUTH_EMULATOR_HOST'), 'Requires local Firebase emulators')
class CatalogRulesTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.project = 'demo-iros-catalog'
        cls.firestore = os.environ['FIRESTORE_EMULATOR_HOST']
        cls.auth = os.environ['FIREBASE_AUTH_EMULATOR_HOST']
        assert cls.firestore.startswith(('127.0.0.1:', 'localhost:'))
        assert cls.auth.startswith(('127.0.0.1:', 'localhost:'))
        cls.root = f'projects/{cls.project}/databases/(default)/documents'
        def user():
            r = cls.request('POST', f'http://{cls.auth}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-key', {'returnSecureToken': True})
            return r[1]['localId'], r[1]['idToken']
        cls.owner, cls.token = user()
        cls.other, cls.other_token = user()

    @staticmethod
    def request(method, url, body=None, token=None):
        headers = {'Content-Type': 'application/json'}
        if token: headers['Authorization'] = 'Bearer ' + token
        req = Request(url, data=json.dumps(body).encode() if body is not None else None, headers=headers, method=method)
        try:
            with urlopen(req, timeout=15) as r: return r.status, json.load(r)
        except HTTPError as e: return e.code, json.load(e)

    def commit(self, sku, token=None, owner=None, revision=1, extras=None, old=None, archive=False):
        fields = {
            'name': {'stringValue': 'Café'}, 'sku': {'stringValue': sku},
            'category': {'stringValue': 'Bebidas'}, 'priceCents': {'integerValue': '4500'},
            'stock': {'integerValue': '20'}, 'revision': {'integerValue': str(revision)},
            'deleted': {'booleanValue': archive},
        }
        transforms = [{'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'}]
        if old: fields['createdAt'] = old['createdAt']
        else: transforms.append({'fieldPath': 'createdAt', 'setToServerValue': 'REQUEST_TIME'})
        fields.update(extras or {})
        name = f'{self.root}/stores/{owner or self.owner}/products/{sku}'
        return self.request('POST', f'http://{self.firestore}/v1/{self.root}:commit',
            {'writes': [{'update': {'name': name, 'fields': fields}, 'updateTransforms': transforms}]}, token or self.token)

    def read(self, sku, token=None):
        return self.request('GET', f'http://{self.firestore}/v1/{self.root}/stores/{self.owner}/products/{sku}', token=token)

    def test_owner_can_create_read_edit_and_archive(self):
        sku = 'P' + uuid.uuid4().hex[:12].upper()
        self.assertEqual(self.commit(sku)[0], 200)
        code, result = self.read(sku, self.token)
        self.assertEqual(code, 200)
        self.assertEqual(self.commit(sku, revision=2, old=result['fields'], archive=True)[0], 200)
        self.assertEqual(self.commit(sku, revision=3, old=result['fields'])[0], 403)

    def test_other_user_cannot_read_or_write_owner_products(self):
        sku = 'P' + uuid.uuid4().hex[:12].upper()
        self.assertEqual(self.commit(sku)[0], 200)
        self.assertEqual(self.read(sku, self.other_token)[0], 403)
        self.assertEqual(self.commit('FOREIGN', token=self.other_token, owner=self.owner)[0], 403)
        self.assertEqual(self.read(sku)[0], 403)

    def test_invalid_data_and_revision_are_rejected(self):
        for extra in [{'priceCents': {'integerValue': '-1'}}, {'stock': {'doubleValue': 1.5}}, {'admin': {'booleanValue': True}}]:
            self.assertEqual(self.commit('P' + uuid.uuid4().hex[:8].upper(), extras=extra)[0], 403)
        sku = 'P' + uuid.uuid4().hex[:8].upper()
        self.assertEqual(self.commit(sku)[0], 200)
        _, result = self.read(sku, self.token)
        self.assertEqual(self.commit(sku, revision=1, old=result['fields'])[0], 403)
        self.assertEqual(self.commit(sku, revision=3, old=result['fields'])[0], 403)
        self.assertEqual(self.commit(sku, revision=2, old=result['fields'])[0], 200)
        self.assertEqual(self.commit(sku, revision=2, old=result['fields'])[0], 403)

    def test_hard_delete_is_rejected(self):
        sku = 'P' + uuid.uuid4().hex[:8].upper()
        self.assertEqual(self.commit(sku)[0], 200)
        code, _ = self.request('DELETE', f'http://{self.firestore}/v1/{self.root}/stores/{self.owner}/products/{sku}', token=self.token)
        self.assertEqual(code, 403)
