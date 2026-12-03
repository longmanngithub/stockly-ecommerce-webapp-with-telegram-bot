from django.db import models


class SyncedOrder(models.Model):
    external_id = models.IntegerField(unique=True)
    order_ref = models.CharField(max_length=40, db_index=True)
    partner_id = models.IntegerField(default=0, db_index=True)
    partner_name = models.CharField(max_length=120, default="Guest")
    country_code = models.CharField(max_length=8, default="US", db_index=True)
    state = models.CharField(max_length=24, default="sale", db_index=True)
    delivery_status = models.CharField(max_length=24, default="pending")
    amount_untaxed = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    amount_tax = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    amount_total = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    source = models.CharField(max_length=24, default="web")
    created_at = models.DateTimeField(db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]


class SyncedOrderLine(models.Model):
    external_line_id = models.IntegerField(unique=True)
    order = models.ForeignKey(SyncedOrder, related_name="lines", on_delete=models.CASCADE)
    sku = models.CharField(max_length=40, db_index=True)
    product_name = models.CharField(max_length=160, default="")
    category_name = models.CharField(max_length=80, default="General", db_index=True)
    quantity = models.PositiveIntegerField(default=0)
    qty_delivered = models.PositiveIntegerField(default=0)
    price_unit = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    old_price = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    discount = models.DecimalField(max_digits=6, decimal_places=2, default=0)
    price_subtotal = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    price_total = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    created_at = models.DateTimeField(db_index=True)

    class Meta:
        ordering = ["-created_at", "sku"]


class SyncRun(models.Model):
    started_at = models.DateTimeField(auto_now_add=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    synced_orders = models.IntegerField(default=0)
    synced_lines = models.IntegerField(default=0)
    status = models.CharField(max_length=24, default="ok")
    error_message = models.TextField(blank=True, default="")
