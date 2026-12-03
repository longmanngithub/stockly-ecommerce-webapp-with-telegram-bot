import csv
from django.http import HttpResponse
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


class HealthView(APIView):
    def get(self, request):
        return Response({"status": "ok", "service": "reports-django"})


class DailySalesView(APIView):
    def get(self, request):
        rows = [
            {
                "day": r["day"].isoformat() if r["day"] else None,
                "sku": r["sku"],
                "product_name": r["product_name"],
                "units": r["units"],
                "revenue": round(float(r["revenue"] or 0), 2),
            }
            for r in daily_sales()[:60]
        ]
        return Response(rows)


class SummaryView(APIView):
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
    def get(self, request):
        return Response({"data": monthly_orders()})


class TopCategoriesView(APIView):
    def get(self, request):
        period = request.query_params.get("period", "monthly")
        return Response({"data": top_categories(period)})


class CountrySalesView(APIView):
    def get(self, request):
        period = request.query_params.get("period", "all")
        return Response({"data": sales_by_country(period)})


class ProductSalesView(APIView):
    def get(self, request):
        return Response({"data": product_sales()})


class ExportCSVView(APIView):
    def get(self, request):
        response = HttpResponse(content_type="text/csv")
        response["Content-Disposition"] = 'attachment; filename="stockly-sales-report.csv"'
        writer = csv.writer(response)
        writer.writerow(["Day", "SKU", "Product", "Units Sold", "Revenue (USD)"])
        for r in daily_sales():
            writer.writerow([
                r["day"].isoformat() if r["day"] else "",
                r["sku"],
                r["product_name"],
                r["units"],
                f"{float(r['revenue'] or 0):.2f}",
            ])
        return response


class SyncOrdersView(APIView):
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
        except Exception as exc:
            return Response({"status": "error", "error": str(exc)}, status=502)
