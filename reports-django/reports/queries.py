from datetime import timedelta
from django.db.models import Avg, Count, F, Sum
from django.db.models.functions import TruncDate, TruncMonth
from django.utils import timezone

from reports.models import SyncedOrder, SyncedOrderLine


def _period_start(period: str):
    now = timezone.now()
    if period == "weekly":
        return now - timedelta(days=7)
    if period == "monthly":
        return now - timedelta(days=30)
    return None


def daily_sales():
    return (
        SyncedOrderLine.objects.filter(order__state__in=["sale", "confirmed"])
        .annotate(day=TruncDate("created_at"))
        .values("day", "sku", "product_name")
        .annotate(units=Sum("quantity"), revenue=Sum("price_total"))
        .order_by("-day", "sku")
    )


def summary_kpis(period: str = "monthly"):
    now = timezone.now()
    since = _period_start(period) or (now - timedelta(days=30))
    window_days = 7 if period == "weekly" else 30
    prev_start = since - timedelta(days=window_days)

    curr_orders = SyncedOrder.objects.filter(state__in=["sale", "confirmed"], created_at__gte=since)
    prev_orders = SyncedOrder.objects.filter(
        state__in=["sale", "confirmed"], created_at__gte=prev_start, created_at__lt=since
    )

    curr_agg = curr_orders.aggregate(
        orders_count=Count("id"),
        revenue=Sum("amount_total"),
        customers=Count("partner_id", distinct=True),
    )
    prev_agg = prev_orders.aggregate(
        orders_count=Count("id"),
        revenue=Sum("amount_total"),
        customers=Count("partner_id", distinct=True),
    )

    total_orders = curr_agg["orders_count"] or 0
    total_revenue = float(curr_agg["revenue"] or 0)
    total_customers = curr_agg["customers"] or 0

    prev_orders_count = prev_agg["orders_count"] or 0
    prev_revenue = float(prev_agg["revenue"] or 0)
    prev_customers = prev_agg["customers"] or 0

    def pct_delta(curr_val, prev_val):
        if prev_val <= 0:
            return 100.0 if curr_val > 0 else 0.0
        return round(((curr_val - prev_val) / prev_val) * 100.0, 1)

    # 7-day daily revenue series for dot-matrix heatmap
    seven_days_ago = now - timedelta(days=6)
    day_rows = (
        SyncedOrder.objects.filter(state__in=["sale", "confirmed"], created_at__date__gte=seven_days_ago.date())
        .annotate(day=TruncDate("created_at"))
        .values("day")
        .annotate(revenue=Sum("amount_total"), orders=Count("id"))
        .order_by("day")
    )
    by_day = {r["day"].isoformat(): {"revenue": float(r["revenue"] or 0), "orders": r["orders"]} for r in day_rows}
    heatmap = []
    for offset in range(6, -1, -1):
        d = (now - timedelta(days=offset)).date()
        iso = d.isoformat()
        heatmap.append({
            "date": iso,
            "label": d.strftime("%a"),
            "revenue": by_day.get(iso, {}).get("revenue", 0.0),
            "orders": by_day.get(iso, {}).get("orders", 0),
        })

    # Sparkline over last 10 confirmed orders / days
    spark_rows = (
        SyncedOrder.objects.filter(state__in=["sale", "confirmed"])
        .annotate(day=TruncDate("created_at"))
        .values("day")
        .annotate(revenue=Sum("amount_total"), orders=Count("id"))
        .order_by("-day")[:10]
    )
    sparkline = [
        {"date": r["day"].isoformat(), "revenue": float(r["revenue"] or 0), "orders": r["orders"]}
        for r in reversed(list(spark_rows))
    ]

    # Source split (Web vs Telegram)
    source_rows = (
        SyncedOrder.objects.filter(state__in=["sale", "confirmed"])
        .values("source")
        .annotate(count=Count("id"))
    )
    source_counts = {r["source"]: r["count"] for r in source_rows}
    web_count = source_counts.get("web", 0) + source_counts.get("api", 0)
    tg_count = source_counts.get("telegram", 0)
    total_src = max(1, web_count + tg_count)

    cancelled_count = SyncedOrder.objects.filter(state="cancel", created_at__gte=since).count()

    return {
        "period": period,
        "total_orders": total_orders,
        "prev_orders": prev_orders_count,
        "orders_delta_pct": pct_delta(total_orders, prev_orders_count),
        "total_customers": total_customers,
        "prev_customers": prev_customers,
        "customers_delta_pct": pct_delta(total_customers, prev_customers),
        "total_revenue": round(total_revenue, 2),
        "prev_revenue": round(prev_revenue, 2),
        "revenue_delta_pct": pct_delta(total_revenue, prev_revenue),
        "cancelled_orders": cancelled_count,
        "source_split": {
            "web_pct": round((web_count / total_src) * 100),
            "telegram_pct": round((tg_count / total_src) * 100),
            "web_count": web_count,
            "telegram_count": tg_count,
        },
        "heatmap_7d": heatmap,
        "sparkline": sparkline,
    }


def monthly_orders():
    rows = (
        SyncedOrder.objects.annotate(month=TruncMonth("created_at"))
        .values("month")
        .annotate(
            confirmed_units=Count("id", filter=models_q_confirmed()),
            cancelled_units=Count("id", filter=models_q_cancelled()),
            confirmed_revenue=Sum("amount_total", filter=models_q_confirmed()),
        )
        .order_by("month")
    )
    return [
        {
            "month": r["month"].strftime("%b"),
            "month_iso": r["month"].strftime("%Y-%m"),
            "sold": r["confirmed_units"] or 0,
            "returned": r["cancelled_units"] or 0,
            "revenue": float(r["confirmed_revenue"] or 0),
        }
        for r in rows
    ]


def models_q_confirmed():
    from django.db.models import Q
    return Q(state__in=["sale", "confirmed"])


def models_q_cancelled():
    from django.db.models import Q
    return Q(state="cancel")


def top_categories(period: str = "monthly"):
    qs = SyncedOrderLine.objects.filter(order__state__in=["sale", "confirmed"])
    since = _period_start(period)
    if since:
        qs = qs.filter(created_at__gte=since)
    rows = list(
        qs.values("category_name")
        .annotate(units=Sum("quantity"), revenue=Sum("price_total"))
        .order_by("-revenue")
    )
    total_rev = sum(float(r["revenue"] or 0) for r in rows) or 1.0
    return [
        {
            "category": r["category_name"] or "General",
            "units": r["units"] or 0,
            "revenue": round(float(r["revenue"] or 0), 2),
            "share_pct": round((float(r["revenue"] or 0) / total_rev) * 100),
        }
        for r in rows
    ]


def sales_by_country(period: str = "all"):
    qs = SyncedOrder.objects.filter(state__in=["sale", "confirmed"])
    since = _period_start(period)
    if since:
        qs = qs.filter(created_at__gte=since)
    rows = list(
        qs.values("country_code")
        .annotate(orders=Count("id"), revenue=Sum("amount_total"))
        .order_by("-revenue")
    )
    total_rev = sum(float(r["revenue"] or 0) for r in rows) or 1.0
    return [
        {
            "country": r["country_code"] or "US",
            "orders": r["orders"] or 0,
            "revenue": round(float(r["revenue"] or 0), 2),
            "share_pct": round((float(r["revenue"] or 0) / total_rev) * 100),
        }
        for r in rows
    ]


def product_sales():
    rows = (
        SyncedOrderLine.objects.filter(order__state__in=["sale", "confirmed"])
        .values("sku", "product_name", "category_name")
        .annotate(
            items_sold=Sum("quantity"),
            revenue=Sum("price_total"),
            avg_price=Avg("price_unit"),
            avg_old_price=Avg("old_price"),
            avg_discount=Avg("discount"),
        )
        .order_by("-items_sold", "sku")
    )
    return [
        {
            "sku": r["sku"],
            "name": r["product_name"] or r["sku"],
            "category": r["category_name"] or "General",
            "items_sold": r["items_sold"] or 0,
            "revenue": round(float(r["revenue"] or 0), 2),
            "new_price": round(float(r["avg_price"] or 0), 2),
            "old_price": round(float(r["avg_old_price"] or 0), 2),
            "sale_pct": round(float(r["avg_discount"] or 0), 1),
        }
        for r in rows
    ]
