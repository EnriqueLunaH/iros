import time
import unittest
from unittest.mock import Mock, patch
from voice_catalog import read_catalog, CatalogTools

CONFIG = {'FIREBASE_PROJECT_ID': 'demo-voice'}


def row(name='Café americano', sku='CAFE', price=4500, stock=20, deleted=False):
    return {'document': {'fields': {
        'name': {'stringValue': name}, 'sku': {'stringValue': sku},
        'category': {'stringValue': 'Bebidas'}, 'priceCents': {'integerValue': str(price)},
        'stock': {'integerValue': str(stock)}, 'deleted': {'booleanValue': deleted},
        'private': {'stringValue': 'must-not-reach-model'},
    }}}


class CatalogTests(unittest.TestCase):
    def query(self, rows, args=None):
        with patch('voice_catalog.requests.post', return_value=Mock(ok=True, json=lambda: rows)) as http:
            result = read_catalog(CONFIG, 'owner', 'fake-auth', 'fake-check', args or {})
        return result, http

    def test_reads_are_bound_to_verified_owner_and_forward_credentials_only_as_headers(self):
        result, http = self.query([row()])
        url = http.call_args.args[0]
        self.assertTrue(url.endswith('/stores/owner:runQuery'))
        self.assertNotIn('fake-auth', url)
        self.assertEqual(http.call_args.kwargs['headers']['Authorization'], 'Bearer fake-auth')
        product = result['products'][0]
        self.assertEqual((product['price'], product['currency'], product['stock']), ('45.00', 'MXN', 20))
        self.assertNotIn('private', product)
        for args in [{'uid': 'other'}, {'path': 'stores/other'}, {'sku': '../other'}, {'limit': True}, {'query': None}]:
            with patch('voice_catalog.requests.post') as network, self.assertRaises(ValueError):
                read_catalog(CONFIG, 'owner', 'fake-auth', 'fake-check', args)
            network.assert_not_called()

    def test_filters_accents_stock_archives_and_preserves_ambiguous_matches(self):
        result, _ = self.query([row(), row('Café americano grande', 'GRANDE', stock=0), row(deleted=True)], {'query': 'cafe americano'})
        self.assertEqual(len(result['products']), 2)
        result, _ = self.query([row(), row(stock=0)], {'availability': 'out_of_stock'})
        self.assertEqual([p['stock'] for p in result['products']], [0])

    def test_empty_partial_and_missing_results_are_distinct(self):
        self.assertEqual(self.query([{'readTime': 'now'}])[0]['products'], [])
        result, _ = self.query([row(sku=f'P{i}') for i in range(201)], {'limit': 2})
        self.assertTrue(result['partialCatalog'])
        self.assertTrue(result['moreMatches'])
        self.assertEqual(len(result['products']), 2)
        with patch('voice_catalog.requests.get', return_value=Mock(ok=False, status_code=404)) as http:
            result = read_catalog(CONFIG, 'owner', 'fake-auth', 'fake-check', {'sku': 'cafe'})
            self.assertEqual(result['products'], [])
            self.assertTrue(http.call_args.args[0].endswith('/products/CAFE'))

    def test_permission_errors_are_not_empty_inventory_and_tools_cannot_write(self):
        with patch('voice_catalog.requests.post', return_value=Mock(ok=False)):
            with self.assertRaises(ValueError):
                read_catalog(CONFIG, 'owner', 'fake-auth', 'fake-check', {})
        tools = CatalogTools(CONFIG, 'owner', 'fake-auth', 'fake-check')
        try:
            tools.submit({'id': 'bad', 'name': 'delete_product', 'args': {}})
            self.assertEqual(tools.completed()[0]['response']['code'], 'tool-unavailable')
            with patch('voice_catalog.read_catalog', return_value={'status': 'ok', 'products': []}):
                tools.submit({'id': 'read', 'name': 'consultar_productos', 'args': {}})
                for _ in range(100):
                    result = tools.completed()
                    if result: break
                    time.sleep(.005)
                self.assertEqual(result[0]['response']['status'], 'ok')
                tools.submit({'id': 'read', 'name': 'consultar_productos', 'args': {}})
                self.assertEqual(tools.completed(), [])
        finally:
            tools.close()
