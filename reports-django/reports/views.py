import csv
import hmac
import logging
from django.conf import settings

logger = logging.getLogger(__name__)
from django.db import connection
from django.http import HttpResponse
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from reports.models import SyncRun
from reports.queries import (
    daily_sales,
    monthly_orders,
    product_sales,
    sales_by_country,
    summary_kpis,
    top_categories,
)
from reports.services import sync_orders_from_laravel


class InternalSecretPermission(BasePermission):
    def has_permission(self, request, view):
        expected = getattr(settings, "INTERNAL_SERVICE_SECRET", "")
        if not expected:
            return bool(getattr(settings, "DEBUG", False))
        provided = (request.headers.get("X-Internal-Secret") or "").strip()
        return bool(provided) and hmac.compare_digest(provided, expected)


class HealthView(APIView):
    def get(self, request):
        return Response({"status": "ok", "service": "reports-django"})


class ReadyView(APIView):
    def get(self, request):
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
            return Response({"status": "ready", "service": "reports-django", "database": "connected"})
        except Exception:
            return Response({"status": "unready", "service": "reports-django"}, status=503)


def _safe_csv_cell(value):
    text = str(value) if value is not None else ""
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{text}"
    return text


class DailySalesView(APIView):
    permission_classes = [InternalSecretPermission]
    throttle_scope = "read"

    def get(self, request):
        qs = daily_sales()
        sku = (request.query_params.get("sku") or "").strip()
        date_from = (request.query_params.get("from") or "").strip()
        date_to = (request.query_params.get("to") or "").strip()
        if sku:
            qs = qs.filter(sku__iexact=sku)
        if date_from:
            qs = qs.filter(created_at__date__gte=date_from)
        if date_to:
            qs = qs.filter(created_at__date__lte=date_to)

        rows = [
            {
                "day": r["day"].isoformat() if r["day"] else None,
                "sku": r["sku"],
                "product_name": r["product_name"],
                "units": r["units"],
                "revenue": round(float(r["revenue"] or 0), 2),
            }
            for r in qs[:120]
        ]
        return Response(rows)


class SummaryView(APIView):
    permission_classes = [InternalSecretPermission]
    throttle_scope = "read"

    def get(self, request):
        period = request.query_params.get("period", "monthly")
        data = summary_kpis(period)
        last_sync = SyncRun.objects.filter(status="ok").order_by("-id").first()
        data["last_sync"] = (
            {
                "synced_orders": last_sync.synced_orders,
                "finished_at": last_sync.finished_at.isoformat() if last_sync.finished_at else None,
            }
            if last_sync
            else None
        )
        return Response(data)


class MonthlyOrdersView(APIView):
    permission_classes = [InternalSecretPermission]
    throttle_scope = "read"

    def get(self, request):
        return Response({"data": monthly_orders()})


class TopCategoriesView(APIView):
    permission_classes = [InternalSecretPermission]
    throttle_scope = "read"

    def get(self, request):
        period = request.query_params.get("period", "monthly")
        return Response({"data": top_categories(period)})


class CountrySalesView(APIView):
    permission_classes = [InternalSecretPermission]
    throttle_scope = "read"

    def get(self, request):
        period = request.query_params.get("period", "all")
        return Response({"data": sales_by_country(period)})


class ProductSalesView(APIView):
    permission_classes = [InternalSecretPermission]
    throttle_scope = "read"

    def get(self, request):
        return Response({"data": product_sales()})


class ExportCSVView(APIView):
    permission_classes = [InternalSecretPermission]
    throttle_scope = "export"

    def get(self, request):
        response = HttpResponse(content_type="text/csv")
        response["Content-Disposition"] = 'attachment; filename="stockly-sales-report.csv"'
        writer = csv.writer(response)
        writer.writerow(["Day", "SKU", "Product", "Units Sold", "Revenue (USD)"])
        for r in daily_sales():
            writer.writerow([
                _safe_csv_cell(r["day"].isoformat() if r["day"] else ""),
                _safe_csv_cell(r["sku"]),
                _safe_csv_cell(r["product_name"]),
                r["units"],
                f"{float(r['revenue'] or 0):.2f}",
            ])
        return response


class SyncOrdersView(APIView):
    permission_classes = [InternalSecretPermission]
    throttle_scope = "sync"

    def post(self, request):
        try:
            run = sync_orders_from_laravel()
            return Response(
                {
                    "status": run.status,
                    "synced_orders": run.synced_orders,
                    "synced_lines": run.synced_lines,
                    "finished_at": run.finished_at.isoformat() if run.finished_at else None,
                }
            )
        except Exception:
            logger.exception("Analytics sync from orders service failed")
            return Response({"status": "error", "error": "upstream_sync_failed"}, status=502)
