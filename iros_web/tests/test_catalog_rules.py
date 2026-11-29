"""Integration tests against local Firebase emulators only, never a cloud project."""
import json
import os
import unittest
import uuid
from unittest.mock import patch
import requests
from voice_catalog import read_catalog
from inventory import apply_sale
from urllib.request import Request, urlopen
from urllib.error import HTTPError


@unittest.skipUnless(os.getenv('FIRESTORE_EMULATOR_HOST') and os.getenv('FIREBASE_AUTH_EMULATOR_HOST'), 'Requires local Firebase emulators')
class CatalogRulesTests(unittest.TestCase):
    def test_store_profile_persists_and_enforces_ownership_schema_and_revision(self):
        # Isolated profile document per test; no cloud data or existing profile changes.
        code, user = self.request('POST', f'http://{self.auth}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-key', {'returnSecureToken': True})
        owner, token = user['localId'], user['idToken']
        path = f'{self.root}/stores/{owner}'
        def save(name, revision=1, created=None, extras=None):
            fields = {'name': {'stringValue': name}, 'revision': {'integerValue': str(revision)}, **(extras or {})}
            transforms = [{'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'}]
            if created: fields['createdAt'] = created
            else: transforms.append({'fieldPath': 'createdAt', 'setToServerValue': 'REQUEST_TIME'})
            return self.request('POST', f'http://{self.firestore}/v1/{self.root}:commit',
                {'writes': [{'update': {'name': path, 'fields': fields}, 'updateTransforms': transforms}]}, token)
        self.assertEqual(save('Café Nuevo')[0],200)
        url = f'http://{self.firestore}/v1/{path}'
        code, profile = self.request('GET',url,token=token)
        self.assertEqual(code,200);self.assertEqual(profile['fields']['name']['stringValue'],'Café Nuevo')
        self.assertEqual(self.request('GET',url,token=self.other_token)[0],403)
        self.assertEqual(self.request('GET',url)[0],403)
        created=profile['fields']['createdAt']
        self.assertEqual(save('Renombrada',2,created)[0],200)
        self.assertEqual(save('Desactualizada',2,created)[0],403)
        for name in ['', '   ', ' name ', 'x'*81, 'Line\nBreak']:
            self.assertEqual(save(name,3,created)[0],403)
        self.assertEqual(save('Admin',3,created,{'admin':{'booleanValue':True}})[0],403)
        self.assertEqual(self.request('DELETE',url,token=token)[0],403)
        self.assertEqual(self.request('PATCH',url,{'fields':profile['fields']},self.other_token)[0],403)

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

    def test_paid_order_updates_each_sku_once_and_keeps_archived_products_archived(self):
        skus = ['SALE' + uuid.uuid4().hex[:8].upper() for _ in range(2)]
        for sku in skus:
            self.assertEqual(self.commit(sku)[0], 200)
        _, product = self.read(skus[1], self.token)
        self.assertEqual(self.commit(skus[1], revision=2, old=product['fields'], archive=True)[0], 200)
        order_id = uuid.uuid4().hex
        items = [{'sku': sku, 'quantity': quantity} for sku, quantity in zip(skus, (3, 7))]
        with requests.Session() as session:
            def send(url, **kwargs):
                return session.post(url.replace('https://firestore.googleapis.com', f'http://{self.firestore}'), **kwargs)
            with patch('inventory.requests.post', side_effect=send):
                config = {'FIREBASE_PROJECT_ID': self.project}
                with self.assertRaises(requests.HTTPError):
                    apply_sale(config, self.owner, order_id, items, {'Authorization': 'Bearer ' + self.other_token})
                for _ in range(2):
                    apply_sale(config, self.owner, order_id, items, {'Authorization': 'Bearer ' + self.token})
        for sku, expected_stock, revision, archived in zip(skus, (17, 13), (2, 3), (False, True)):
            _, product = self.read(sku, self.token)
            self.assertEqual(product['fields']['stock']['integerValue'], str(expected_stock))
            self.assertEqual(product['fields']['revision']['integerValue'], str(revision))
            self.assertEqual(product['fields']['deleted']['booleanValue'], archived)
        marker = f'http://{self.firestore}/v1/{self.root}/stores/{self.owner}/inventorySales/{order_id}'
        self.assertEqual(self.request('GET', marker, token=self.token)[0], 200)
        self.assertEqual(self.request('GET', marker, token=self.other_token)[0], 403)
        self.assertEqual(self.request('DELETE', marker, token=self.token)[0], 403)

    def test_voice_reader_uses_owner_rules_and_reads_current_values(self):
        sku = 'VOICE' + uuid.uuid4().hex[:8].upper()
        self.assertEqual(self.commit(sku)[0], 200)
        session = requests.Session()
        def transport(method):
            def send(url, **kwargs):
                self.assertTrue(url.startswith('https://firestore.googleapis.com/'))
                return session.request(method, url.replace('https://firestore.googleapis.com',
                                       f'http://{self.firestore}'), **kwargs)
            return send
        with patch('voice_catalog.requests.post', side_effect=transport('POST')), patch(
                'voice_catalog.requests.get', side_effect=transport('GET')):
            config = {'FIREBASE_PROJECT_ID': self.project}
            result = read_catalog(config, self.owner, self.token, 'fake-app-check', {'sku': sku})
            self.assertEqual(result['products'][0]['price'], '45.00')
            _, document = self.read(sku, self.token)
            self.assertEqual(self.commit(sku, revision=2, old=document['fields'],
                                        extras={'priceCents': {'integerValue': '5000'}})[0], 200)
            fresh = read_catalog(config, self.owner, self.token, 'fake-app-check', {'sku': sku})
            self.assertEqual(fresh['products'][0]['price'], '50.00')
            listed = read_catalog(config, self.owner, self.token, 'fake-app-check', {})
            self.assertTrue(any(p['sku'] == sku for p in listed['products']) or listed['moreMatches'])
            for query in ({}, {'sku': sku}):
                with self.assertRaises(ValueError):
                    read_catalog(config, self.owner, self.other_token, 'fake-app-check', query)
        session.close()
