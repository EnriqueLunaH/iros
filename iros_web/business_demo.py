"""Empty Business state. Catalog records come only from authenticated Firestore snapshots."""


def dashboard_data():
    return {
        "products": [],
        "chart_sales": [],
        # Inert DOM templates need a neutral shape, never seeded catalog records.
        "product_template": {"name": "Producto", "sku": "", "category": "", "price": 0, "stock": 0},
    }
