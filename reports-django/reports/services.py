import requests
from django.conf import settings
from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from reports.models import SyncedOrder, SyncedOrderLine, SyncRun


def sync_orders_from_laravel(orders_url: str | None = None) -> SyncRun:
    base_url = (orders_url or settings.ORDERS_URL).rstrip("/")
    run = SyncRun.objects.create(status="running")
    try:
        headers = {}
        secret = getattr(settings, "INTERNAL_SERVICE_SECRET", "")
        if secret:
            headers["X-Internal-Secret"] = secret
        resp = requests.get(
            f"{base_url}/api/orders",
            params={"per_page": "all"},
            headers=headers,
            timeout=5,
        )
        resp.raise_for_status()
        payload = resp.json()
        raw_orders = payload.get("data", [])

        synced_orders = 0
        synced_lines = 0

        with transaction.atomic():
            order_objs = []
            for o in raw_orders:
                ext_id = int(o.get("external_id") or o["id"])
                created_raw = o.get("date_order") or o.get("created_at")
                dt = parse_datetime(created_raw) if created_raw else None
                if dt is None:
                    dt = timezone.now()
                elif timezone.is_naive(dt):
                    dt = timezone.make_aware(dt, timezone.utc)

                order_objs.append(
                    SyncedOrder(
                        external_id=ext_id,
                        order_ref=o.get("order_ref") or o.get("name") or f"SO{ext_id:05d}",
                        partner_id=int(o.get("partner_id") or 0),
                        partner_name=o.get("partner_name") or "Guest",
                        country_code=(o.get("country_code") or "US")[:8],
                        state=o.get("state") or ("sale" if o.get("status") == "confirmed" else "draft"),
                        delivery_status=o.get("delivery_status") or "pending",
                        amount_untaxed=float(o.get("amount_untaxed") or 0),
                        amount_tax=float(o.get("amount_tax") or 0),
                        amount_total=float(o.get("amount_total") or 0),
                        source=o.get("source") or "web",
                        created_at=dt,
                    )
                )

            if order_objs:
                SyncedOrder.objects.bulk_create(
                    order_objs,
                    update_conflicts=True,
                    unique_fields=["external_id"],
                    update_fields=[
                        "order_ref",
                        "partner_id",
                        "partner_name",
                        "country_code",
                        "state",
                        "delivery_status",
                        "amount_untaxed",
                        "amount_tax",
                        "amount_total",
                        "source",
                    ],
                )
                synced_orders = len(order_objs)

            order_map = {
                so.external_id: so
                for so in SyncedOrder.objects.filter(
                    external_id__in=[obj.external_id for obj in order_objs]
                )
            }

            line_objs = []
            for o in raw_orders:
                ext_id = int(o.get("external_id") or o["id"])
                parent = order_map.get(ext_id)
                if not parent:
                    continue
                lines = o.get("lines") or []
                if not lines and o.get("sku"):
                    # Support Lab 3 minimal order shape {external_id, sku, quantity, status, created_at}
                    lines = [
                        {
                            "id": ext_id * 1000 + 1,
                            "sku": o["sku"],
                            "product_name": o["sku"],
                            "category_name": "General",
                            "product_uom_qty": o.get("quantity", 1),
                            "qty_delivered": 0,
                            "price_unit": o.get("amount_total", 0),
                            "old_price": o.get("amount_total", 0),
                            "discount": 0,
                            "price_subtotal": o.get("amount_total", 0),
                            "price_total": o.get("amount_total", 0),
                        }
                    ]

                for idx, ln in enumerate(lines, start=1):
                    ext_line_id = int(ln.get("id") or (ext_id * 1000 + idx))
                    qty = int(float(ln.get("product_uom_qty") or ln.get("quantity") or 0))
                    qty_del = int(float(ln.get("qty_delivered") or 0))
                    line_objs.append(
                        SyncedOrderLine(
                            external_line_id=ext_line_id,
                            order=parent,
                            sku=ln.get("sku") or "",
                            product_name=ln.get("product_name") or ln.get("sku") or "",
                            category_name=ln.get("category_name") or "General",
                            quantity=qty,
                            qty_delivered=qty_del,
                            price_unit=float(ln.get("price_unit") or 0),
                            old_price=float(ln.get("old_price") or 0),
                            discount=float(ln.get("discount") or 0),
                            price_subtotal=float(ln.get("price_subtotal") or 0),
                            price_total=float(ln.get("price_total") or 0),
                            created_at=parent.created_at,
                        )
                    )

            if line_objs:
                SyncedOrderLine.objects.bulk_create(
                    line_objs,
                    update_conflicts=True,
                    unique_fields=["external_line_id"],
                    update_fields=[
                        "sku",
                        "product_name",
                        "category_name",
                        "quantity",
                        "qty_delivered",
                        "price_unit",
                        "old_price",
                        "discount",
                        "price_subtotal",
                        "price_total",
                    ],
                )
                synced_lines = len(line_objs)

        run.synced_orders = synced_orders
        run.synced_lines = synced_lines
        run.status = "ok"
        run.finished_at = timezone.now()
        run.save()
        return run
    except Exception as exc:
        run.status = "error"
        run.error_message = str(exc)
        run.finished_at = timezone.now()
        run.save()
        raise
