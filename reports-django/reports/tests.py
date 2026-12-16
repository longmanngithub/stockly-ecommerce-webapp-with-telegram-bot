from unittest.mock import Mock, patch
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from reports.services import sync_orders_from_laravel


class ReportsIntegrationTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    @override_settings(DEBUG=True, INTERNAL_SERVICE_SECRET="")
    def test_probes_and_internal_secret_guard(self):
        self.assertEqual(self.client.get("/api/healthz").status_code, 200)
        self.assertEqual(self.client.get("/api/readyz").status_code, 200)

        with override_settings(INTERNAL_SERVICE_SECRET="secret-xyz"):
            self.assertEqual(self.client.get("/api/reports/daily-sales").status_code, 403)
            self.assertEqual(
                self.client.get("/api/reports/daily-sales", HTTP_X_INTERNAL_SECRET="secret-xyz").status_code,
                200,
            )

    @override_settings(DEBUG=True, INTERNAL_SERVICE_SECRET="")
    @patch("reports.services.requests.get")
    def test_sync_orders_idempotent_and_cancellation_updates_daily_sales(self, mock_get):
        now_iso = timezone.now().isoformat()
        confirmed_payload = {
            "data": [
                {
                    "external_id": 101,
                    "order_ref": "SO00101",
                    "partner_id": 1,
                    "partner_name": "Elena Vance",
                    "country_code": "US",
                    "state": "sale",
                    "delivery_status": "full",
                    "amount_untaxed": 216.60,
                    "amount_tax": 0,
                    "amount_total": 216.60,
                    "source": "web",
                    "created_at": now_iso,
                    "lines": [
                        {
                            "id": 501,
                            "sku": "SKU-1",
                            "product_name": "Phone (3a) Pro",
                            "category_name": "Phones",
                            "product_uom_qty": 2,
                            "qty_delivered": 2,
                            "price_unit": 108.30,
                            "old_price": 114.00,
                            "discount": 5,
                            "price_subtotal": 216.60,
                            "price_total": 216.60,
                        }
                    ],
                },
                {
                    "external_id": 102,
                    "order_ref": "SO00102",
                    "partner_id": 2,
                    "partner_name": "Kenji Sato",
                    "country_code": "JP",
                    "state": "sale",
                    "delivery_status": "pending",
                    "amount_untaxed": 129.60,
                    "amount_tax": 0,
                    "amount_total": 129.60,
                    "source": "telegram",
                    "created_at": now_iso,
                    "lines": [
                        {
                            "id": 502,
                            "sku": "SKU-2",
                            "product_name": "Phone (3a)",
                            "category_name": "Phones",
                            "product_uom_qty": 1,
                            "qty_delivered": 0,
                            "price_unit": 129.60,
                            "old_price": 140.90,
                            "discount": 8,
                            "price_subtotal": 129.60,
                            "price_total": 129.60,
                        }
                    ],
                },
            ]
        }

        resp_mock = Mock()
        resp_mock.json.return_value = confirmed_payload
        resp_mock.raise_for_status.return_value = None
        mock_get.return_value = resp_mock

        run1 = sync_orders_from_laravel("http://orders.test")
        self.assertEqual(run1.synced_orders, 2)

        run2 = sync_orders_from_laravel("http://orders.test")
        self.assertEqual(run2.synced_orders, 2)

        res = self.client.get("/api/reports/daily-sales")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(res.json()), 2)

        summary = self.client.get("/api/reports/summary?period=monthly")
        self.assertEqual(summary.status_code, 200)
        self.assertEqual(summary.json()["total_orders"], 2)
        self.assertAlmostEqual(summary.json()["total_revenue"], 346.20, places=2)

        # Cancel order 102 -> re-sync must exclude it from confirmed daily sales
        confirmed_payload["data"][1]["state"] = "cancel"
        sync_orders_from_laravel("http://orders.test")

        res_after = self.client.get("/api/reports/daily-sales")
        self.assertEqual(res_after.status_code, 200)
        self.assertEqual(len(res_after.json()), 1)
        self.assertEqual(res_after.json()[0]["sku"], "SKU-1")

        csv_res = self.client.get("/api/reports/export.csv")
        self.assertEqual(csv_res.status_code, 200)
        self.assertIn("text/csv", csv_res["Content-Type"])
        self.assertIn("SKU-1", csv_res.content.decode())
        self.assertNotIn("SKU-2", csv_res.content.decode())

    @override_settings(DEBUG=False, INTERNAL_SERVICE_SECRET="")
    def test_fail_closed_in_production_without_internal_secret(self):
        self.assertEqual(self.client.get("/api/reports/summary").status_code, 403)
        self.assertEqual(self.client.get("/api/reports/export.csv").status_code, 403)
        self.assertEqual(self.client.post("/api/reports/sync").status_code, 403)

    @override_settings(DEBUG=True, INTERNAL_SERVICE_SECRET="secret-test")
    @patch("reports.services.requests.get")
    def test_all_analytics_endpoints_filters_and_post_sync(self, mock_get):
        now_iso = timezone.now().isoformat()
        payload = {
            "data": [
                {
                    "external_id": 201,
                    "order_ref": "SO00201",
                    "partner_id": 10,
                    "partner_name": "Clara Sterling",
                    "country_code": "UK",
                    "state": "sale",
                    "delivery_status": "full",
                    "amount_untaxed": 349.00,
                    "amount_tax": 0,
                    "amount_total": 349.00,
                    "source": "web",
                    "created_at": now_iso,
                    "lines": [
                        {
                            "id": 601,
                            "sku": "SKU-5",
                            "product_name": "Headphone (1) Pro",
                            "category_name": "Audio",
                            "product_uom_qty": 1,
                            "qty_delivered": 1,
                            "price_unit": 349.00,
                            "old_price": 349.00,
                            "discount": 0,
                            "price_subtotal": 349.00,
                            "price_total": 349.00,
                        }
                    ],
                },
                {
                    "external_id": 202,
                    "order_ref": "SO00202",
                    "partner_id": 11,
                    "partner_name": "Mateo Ruiz",
                    "country_code": "ES",
                    "state": "sale",
                    "delivery_status": "pending",
                    "amount_untaxed": 699.00,
                    "amount_tax": 0,
                    "amount_total": 699.00,
                    "source": "telegram",
                    "created_at": now_iso,
                    "lines": [
                        {
                            "id": 602,
                            "sku": "SKU-8",
                            "product_name": "Phone (3)",
                            "category_name": "Phones",
                            "product_uom_qty": 1,
                            "qty_delivered": 0,
                            "price_unit": 699.00,
                            "old_price": 699.00,
                            "discount": 0,
                            "price_subtotal": 699.00,
                            "price_total": 699.00,
                        }
                    ],
                },
            ]
        }

        resp_mock = Mock()
        resp_mock.json.return_value = payload
        resp_mock.raise_for_status.return_value = None
        mock_get.return_value = resp_mock

        headers = {"HTTP_X_INTERNAL_SECRET": "secret-test"}

        sync_res = self.client.post("/api/reports/sync", **headers)
        self.assertEqual(sync_res.status_code, 200)
        self.assertEqual(sync_res.json()["synced_orders"], 2)

        for period in ("all", "weekly", "monthly"):
            sum_res = self.client.get(f"/api/reports/summary?period={period}", **headers)
            self.assertEqual(sum_res.status_code, 200)
            self.assertIsNotNone(sum_res.json()["last_sync"])

        monthly = self.client.get("/api/reports/monthly-orders", **headers)
        self.assertEqual(monthly.status_code, 200)
        self.assertIn("data", monthly.json())

        cats = self.client.get("/api/reports/top-categories?period=all", **headers)
        self.assertEqual(cats.status_code, 200)
        cat_names = [c["category"] for c in cats.json()["data"]]
        self.assertIn("Audio", cat_names)
        self.assertIn("Phones", cat_names)

        countries = self.client.get("/api/reports/sales-by-country?period=all", **headers)
        self.assertEqual(countries.status_code, 200)
        country_codes = [c["country"] for c in countries.json()["data"]]
        self.assertIn("UK", country_codes)
        self.assertIn("ES", country_codes)

        prods = self.client.get("/api/reports/product-sales", **headers)
        self.assertEqual(prods.status_code, 200)
        self.assertGreaterEqual(len(prods.json()["data"]), 2)

        filtered = self.client.get("/api/reports/daily-sales?sku=SKU-5", **headers)
        self.assertEqual(filtered.status_code, 200)
        self.assertEqual(len(filtered.json()), 1)
        self.assertEqual(filtered.json()[0]["sku"], "SKU-5")

    @override_settings(DEBUG=True, INTERNAL_SERVICE_SECRET="secret-test")
    @patch("reports.services.requests.get")
    def test_csv_formula_injection_sanitized_and_no_swagger_routes(self, mock_get):
        now_iso = timezone.now().isoformat()
        resp_mock = Mock()
        resp_mock.json.return_value = {
            "data": [
                {
                    "external_id": 301,
                    "order_ref": "SO00301",
                    "partner_id": 20,
                    "partner_name": "Formula Test",
                    "country_code": "US",
                    "state": "sale",
                    "delivery_status": "full",
                    "amount_untaxed": 100.0,
                    "amount_tax": 0,
                    "amount_total": 100.0,
                    "source": "web",
                    "created_at": now_iso,
                    "lines": [
                        {
                            "id": 701,
                            "sku": "=CMD|' /C calc'!A0",
                            "product_name": "+SUM(A1:A2)",
                            "category_name": "Audio",
                            "product_uom_qty": 1,
                            "qty_delivered": 1,
                            "price_unit": 100.0,
                            "old_price": 100.0,
                            "discount": 0,
                            "price_subtotal": 100.0,
                            "price_total": 100.0,
                        }
                    ],
                }
            ]
        }
        resp_mock.raise_for_status.return_value = None
        mock_get.return_value = resp_mock

        sync_orders_from_laravel("http://orders.test")
        csv_res = self.client.get("/api/reports/export.csv", HTTP_X_INTERNAL_SECRET="secret-test")
        self.assertEqual(csv_res.status_code, 200)
        body = csv_res.content.decode()
        self.assertIn("'=CMD|' /C calc'!A0", body)
        self.assertIn("'+SUM(A1:A2)", body)

        for path in ("/docs", "/api/docs", "/swagger", "/openapi.yaml", "/admin/"):
            self.assertEqual(self.client.get(path).status_code, 404)
