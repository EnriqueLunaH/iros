"""Decision support from paid IROS orders, independent of the store's product category."""

import json
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from itertools import combinations
from math import ceil
from statistics import mean, pstdev


HISTORY_DAYS = 84
FORECAST_DAYS = 7


def days_between(first, stop):
    return [first + timedelta(days=offset) for offset in range((stop - first).days)]


def sold_lines(serialized):
    for item in json.loads(serialized):
        sku, name, unit = item.get('sku'), item.get('name'), item.get('unitAmount')
        if not sku or not name or type(unit) is not int or unit < 0:
            continue
        try:
            quantity = Decimal(str(item.get('quantity')))
        except InvalidOperation:
            continue
        if not quantity.is_finite() or not 0 < quantity <= 999:
            continue
        revenue = int((quantity * unit).to_integral_value(rounding=ROUND_HALF_UP))
        yield sku, name, quantity, revenue


def forecast_revenue(days, daily, today):
    amounts = [daily[day] for day in days]
    if len(amounts) < 56 or sum(value > 0 for value in amounts) < 16:
        return None

    def predict(history, offsets, weekly):
        if weekly:
            # Each offset is 0-based from the first day after the training window.
            return [mean(history[-7 + offset % 7::-7][:4]) for offset in offsets]
        baseline = mean(history[-28:])
        return [baseline for _ in offsets]

    def validation_error(weekly):
        errors = []
        for cutoff in range(len(amounts) - 28, len(amounts), FORECAST_DAYS):
            actual = amounts[cutoff:cutoff + FORECAST_DAYS]
            prediction = predict(amounts[:cutoff], range(FORECAST_DAYS), weekly)
            errors.extend(abs(expected - observed) for expected, observed in zip(prediction, actual))
        return mean(errors)

    rolling_error, weekly_error = validation_error(False), validation_error(True)
    weekly = weekly_error < rolling_error
    # Today's partial sales are excluded, and the displayed horizon starts tomorrow.
    projected = predict(amounts, range(1, FORECAST_DAYS + 1), weekly)
    return {
        'method': 'weekday_average' if weekly else 'rolling_average',
        'observedDays': len(amounts),
        'validationDays': 28,
        'dailyMaeCents': round(min(rolling_error, weekly_error)),
        'days': [{'date': (today + timedelta(days=offset)).isoformat(), 'totalCents': round(value)}
                 for offset, value in enumerate(projected, 1)],
    }


def demand_class(weekly_quantities, weeks):
    observed_weeks = [week for week in weeks if weekly_quantities and week >= min(weekly_quantities)]
    # Skip the first, potentially incomplete product week.
    quantities = [float(weekly_quantities[week]) for week in observed_weeks[1:]]
    if len(quantities) < 6 or not any(quantities):
        return None
    variation = pstdev(quantities) / mean(quantities)
    return 'X' if variation <= 0.5 else 'Y' if variation <= 1 else 'Z'


def product_ranking(products, weekly_quantities, weeks):
    ranked = sorted(products.items(), key=lambda row: (-row[1]['revenueCents'], row[0]))
    total = sum(product['revenueCents'] for _, product in ranked)
    cumulative = 0
    for sku, product in ranked:
        value = product['revenueCents']
        product['revenueShare'] = round(value / total, 4) if total else None
        product['abc'] = ('A' if 100 * cumulative < 80 * total else 'B' if 100 * cumulative < 95 * total else 'C') if total else None
        product['xyz'] = demand_class(weekly_quantities.get(sku), weeks)
        product['quantity'] = float(product['quantity'])
        cumulative += value
    return [product for _, product in ranked]


def basket_pair(products, baskets, pairs, baskets_count):
    if baskets_count < 20:
        return None
    minimum = max(3, ceil(0.05 * baskets_count))
    candidates = [
        (left, right, count, count * baskets_count / (baskets[left] * baskets[right]))
        for (left, right), count in pairs.items()
        if count >= minimum and count * baskets_count > baskets[left] * baskets[right]
    ]
    if not candidates:
        return None
    left, right, count, lift = min(candidates, key=lambda row: (-row[2], -row[3], row[:2]))
    return {
        'products': [products[left]['name'], products[right]['name']],
        'orders': count, 'sampleOrders': baskets_count,
        'support': round(count / baskets_count, 4), 'lift': round(lift, 2),
    }


def analyze_sales(rows, *, period, start, end, now, timezone, first_paid_day):
    today = now.date()
    observed_start = max(today - timedelta(days=HISTORY_DAYS), first_paid_day) if first_paid_day else today
    history_days = days_between(observed_start, today)
    complete_weeks = [day for day in history_days if day.weekday() == 0 and day + timedelta(days=7) <= today]
    weekly_quantities = defaultdict(Counter)
    daily, baskets, pairs = Counter(), Counter(), Counter()
    products = {}
    baskets_count = 0
    if period in ('today', 'yesterday'):
        bucket_kind, keys = 'hour', range(now.hour + 1 if period == 'today' else 24)
    elif period == 'year':
        bucket_kind = 'month'
        keys = [today.replace(month=month, day=1).isoformat() for month in range(1, today.month + 1)]
    else:
        bucket_kind = 'day'
        keys = [day.isoformat() for day in days_between(start, end + timedelta(days=1))]
    series = {key: {'key': key, 'totalCents': 0, 'orders': 0} for key in keys}
    for row in rows:
        paid = datetime.fromtimestamp(row['paid'], timezone)
        day = paid.date()
        in_period = start <= day <= end
        in_history = observed_start <= day < today
        if not (in_period or in_history):
            continue
        if in_period:
            key = paid.hour if bucket_kind == 'hour' else paid.replace(day=1).date().isoformat() if bucket_kind == 'month' else day.isoformat()
            series[key]['totalCents'] += row['total']
            series[key]['orders'] += 1
        if in_history:
            daily[day] += row['total']
        skus = set()
        week = day - timedelta(days=day.weekday())
        for sku, name, quantity, revenue in sold_lines(row['items']):
            if in_history and week in complete_weeks:
                weekly_quantities[sku][week] += quantity
            if in_period:
                product = products.setdefault(sku, {'sku': sku, 'name': name, 'quantity': Decimal(0), 'revenueCents': 0})
                product['quantity'] += quantity
                product['revenueCents'] += revenue
                skus.add(sku)
        if skus:
            baskets_count += 1
            baskets.update(skus)
            pairs.update(combinations(sorted(skus), 2))

    ranked = product_ranking(products, weekly_quantities, complete_weeks)
    return {
        'from': start.isoformat(), 'through': end.isoformat(),
        'partialToday': end == today, 'bucketKind': bucket_kind, 'series': list(series.values()),
        'productCount': len(ranked), 'products': ranked[:5],
        'mostQuantity': max(ranked, key=lambda p: p['quantity'], default=None),
        'leastQuantity': min(ranked, key=lambda p: p['quantity'], default=None),
        'pair': basket_pair(products, baskets, pairs, baskets_count),
        'forecast': forecast_revenue(history_days, daily, today),
        'observedDays': len(history_days),
    }
