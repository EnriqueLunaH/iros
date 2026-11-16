"""Shared illustrative data for the seller dashboard. No persistence or payments."""

PRODUCTS = (
    {"name": "Café filtrado", "sku": "CAFE", "category": "Bebidas", "price": 3.20, "stock": 24},
    {"name": "Croissant", "sku": "SANT", "category": "Panadería", "price": 2.80, "stock": 8},
    {"name": "Tostada de aguacate", "sku": "TADA", "category": "Cocina", "price": 6.50, "stock": 12},
    {"name": "Limonada", "sku": "NADA", "category": "Bebidas", "price": 3.80, "stock": 4},
    {"name": "Galleta de avena", "sku": "LETA", "category": "Panadería", "price": 1.90, "stock": 18},
)

SALES = (
    {"id": "DEMO-001", "time": "09:15", "amount": 65, "items": 1},
    {"id": "DEMO-002", "time": "10:30", "amount": 125, "items": 2},
    {"id": "DEMO-003", "time": "11:10", "amount": 190, "items": 3},
    {"id": "DEMO-004", "time": "12:45", "amount": 130, "items": 2},
    {"id": "DEMO-005", "time": "13:20", "amount": 255, "items": 4},
)


def dashboard_data():
    return {"products": PRODUCTS, "chart_sales": SALES}
