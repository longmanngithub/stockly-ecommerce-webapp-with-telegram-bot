from unittest.mock import Mock, patch
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from reports.services import sync_orders_from_laravel


class ReportsIntegrationTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def test_probes_and_internal_secret_guard(self):
        self.assertEqual(self.client.get("/api/healthz").status_code, 200)
        self.assertEqual(self.client.get("/api/readyz").status_code, 200)

        with override_settings(INTERNAL_SERVICE_SECRET="secret-xyz"):
            self.assertEqual(self.client.get("/api/reports/daily-sales").status_code, 403)
            self.assertEqual(
                self.client.get("/api/reports/daily-sales", HTTP_X_INTERNAL_SECRET="secret-xyz").status_code,
                200,
            )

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
                            "product_name": "Jacquemus Largo",
                            "category_name": "T-shirts",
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
                            "product_name": "Aries x Umbro Centenary",
                            "category_name": "T-shirts",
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
        self.assertIn("SKU-1", csv_res.content.decode())
        self.assertNotIn("SKU-2", csv_res.content.decode())
