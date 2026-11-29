"""Apply a confirmed sale to the seller's Firestore catalog exactly once."""

from collections import Counter
from urllib.parse import quote

import requests


def apply_sale(config, seller, order_id, items, headers):
    database = f"projects/{config['FIREBASE_PROJECT_ID']}/databases/(default)/documents"
    root = f'{database}/stores/{seller}'
    marker = f'{root}/inventorySales/{order_id}'
    quantities = Counter()
    for item in items:
        quantities[f"{root}/products/{item['sku']}"] += item['quantity']
    endpoint = 'https://firestore.googleapis.com/v1/' + quote(database, safe='/()')

    for _ in range(3):
        response = requests.post(endpoint + ':batchGet', headers=headers, timeout=(3, 5),
                                 json={'documents': [marker, *quantities]})
        response.raise_for_status()
        documents = {}
        rows = response.json()
        if not isinstance(rows, list):
            raise ValueError('inventory-read-failed')
        for row in rows:
            if 'found' in row:
                documents[row['found']['name']] = row['found']
            else:
                documents[row['missing']] = None
        if documents[marker] is not None:
            return
        shortages = {}
        writes = []
        for name, quantity in quantities.items():
            product = documents[name]
            sku = name.rsplit('/', 1)[-1]
            stock = int(product['fields']['stock']['integerValue']) if product is not None else 0
            if stock < quantity:
                shortages[sku] = {'integerValue': str(quantity - stock)}
            if not stock:
                continue
            revision = int(product['fields']['revision']['integerValue'])
            writes.append({
                'update': {'name': name, 'fields': {
                    'stock': {'integerValue': str(max(0, stock - quantity))},
                    'revision': {'integerValue': str(revision + 1)},
                }},
                'updateMask': {'fieldPaths': ['stock', 'revision']},
                'updateTransforms': [{'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'}],
                'currentDocument': {'updateTime': product['updateTime']},
            })
        writes.append({
            'update': {'name': marker, 'fields': {'shortages': {'mapValue': {'fields': shortages}}}},
            'updateTransforms': [{'fieldPath': 'appliedAt', 'setToServerValue': 'REQUEST_TIME'}],
            'currentDocument': {'exists': False},
        })
        result = requests.post(endpoint + ':commit', headers=headers, timeout=(3, 5), json={'writes': writes})
        if result.ok:
            return
        if result.json().get('error', {}).get('status') not in ('ALREADY_EXISTS', 'FAILED_PRECONDITION', 'ABORTED'):
            result.raise_for_status()
    raise ValueError('inventory-conflict')
