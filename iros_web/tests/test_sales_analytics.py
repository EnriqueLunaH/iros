import json
import unittest
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from sales_analytics import analyze_sales


ZONE = ZoneInfo('America/Mexico_City')
NOW = datetime(2026, 11, 26, 12, tzinfo=ZONE)


def line(sku, quantity, cents):
    return {'sku': sku, 'name': sku, 'quantity': quantity, 'unitAmount': cents}


def sale(days_ago, total, *items):
    return {'paid': int((NOW - timedelta(days=days_ago)).timestamp()),
            'total': total, 'items': json.dumps(items)}


def monthly_report(rows, observed_start):
    return analyze_sales(rows, period='month', start=NOW.date().replace(day=1), end=NOW.date(),
                         now=NOW, timezone=ZONE, first_paid_day=observed_start)


class SalesAnalyticsTests(unittest.TestCase):
    def test_abc_uses_revenue_and_baskets_use_distinct_skus_per_order(self):
        rows = ([sale(0, 4000, line('Harina', '0.5', 6000), line('Harina', '0.1', 6000), line('Bolsa', 2, 200))] * 5
                + [sale(1, 1000, line('Pan', 1, 1000))] * 15)
        report = monthly_report(rows, NOW.date() - timedelta(days=1))
        top = report['products'][0]
        self.assertEqual((top['name'], top['quantity'], top['revenueCents'], top['abc'], top['xyz']),
                         ('Harina', 3, 18000, 'A', None))
        self.assertEqual(report['mostQuantity']['sku'], 'Pan')
        self.assertEqual(report['leastQuantity']['sku'], 'Harina')
        self.assertEqual(report['pair'], {'products': ['Bolsa', 'Harina'], 'orders': 5,
                                         'sampleOrders': 20, 'support': 0.25, 'lift': 4})
        self.assertIsNone(report['forecast'])
        self.assertIsNone(monthly_report(rows[:19], NOW.date())['pair'])

    def test_forecast_validates_on_complete_days_and_selects_the_weekday_pattern(self):
        rows = []
        for offset in range(1, 85):
            day = NOW - timedelta(days=offset)
            daily = 9000 if day.weekday() == 4 else 1000
            items = [line('Pan', 1, 1000)]
            if day.weekday() == 4:
                items.append(line('Especial', 1, 8000))
            rows.append(sale(offset, daily, *items))
        rows.append(sale(0, 900000, line('Pan', 900, 1000)))
        report = monthly_report(rows, NOW.date() - timedelta(days=84))
        forecast = report['forecast']
        self.assertEqual(forecast['method'], 'weekday_average')
        self.assertEqual(forecast['validationDays'], 28)
        self.assertEqual(forecast['dailyMaeCents'], 0)
        self.assertEqual(forecast['days'][0], {'date': '2026-11-27', 'totalCents': 9000})
        self.assertEqual([row['totalCents'] for row in forecast['days'][1:]], [1000] * 6)
        self.assertEqual(next(item for item in report['products'] if item['name'] == 'Pan')['xyz'], 'X')
