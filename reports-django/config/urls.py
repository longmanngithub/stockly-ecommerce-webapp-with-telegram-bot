from django.urls import path
from reports.views import (
    CountrySalesView,
    DailySalesView,
    ExportCSVView,
    HealthView,
    MonthlyOrdersView,
    ProductSalesView,
    ReadyView,
    SummaryView,
    SyncOrdersView,
    TopCategoriesView,
)

urlpatterns = [
    path("api/health", HealthView.as_view(), name="health"),
    path("api/healthz", HealthView.as_view(), name="healthz"),
    path("api/readyz", ReadyView.as_view(), name="readyz"),
    path("api/reports/daily-sales", DailySalesView.as_view(), name="daily-sales"),
    path("api/reports/summary", SummaryView.as_view(), name="summary"),
    path("api/reports/monthly-orders", MonthlyOrdersView.as_view(), name="monthly-orders"),
    path("api/reports/top-categories", TopCategoriesView.as_view(), name="top-categories"),
    path("api/reports/sales-by-country", CountrySalesView.as_view(), name="sales-by-country"),
    path("api/reports/product-sales", ProductSalesView.as_view(), name="product-sales"),
    path("api/reports/export.csv", ExportCSVView.as_view(), name="export-csv"),
    path("api/reports/sync", SyncOrdersView.as_view(), name="sync-orders"),
]
