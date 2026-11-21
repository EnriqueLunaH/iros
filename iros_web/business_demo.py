"""Empty Business state. Catalog records come only from authenticated Firestore snapshots."""

from i18n import translate


def dashboard_data():
    return {
        "products": [],
        "chart_sales": [],
        # Inert DOM templates need a neutral shape, never seeded catalog records.
        "product_template": {"name": translate("Producto"), "sku": "", "category": "", "price": 0, "stock": 0},
    }
