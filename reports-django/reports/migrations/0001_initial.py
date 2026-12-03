from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True
    dependencies = []

    operations = [
        migrations.CreateModel(
            name="SyncedOrder",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("external_id", models.IntegerField(unique=True)),
                ("order_ref", models.CharField(db_index=True, max_length=40)),
                ("partner_id", models.IntegerField(db_index=True, default=0)),
                ("partner_name", models.CharField(default="Guest", max_length=120)),
                ("country_code", models.CharField(db_index=True, default="US", max_length=8)),
                ("state", models.CharField(db_index=True, default="sale", max_length=24)),
                ("delivery_status", models.CharField(default="pending", max_length=24)),
                ("amount_untaxed", models.DecimalField(decimal_places=2, default=0, max_digits=14)),
                ("amount_tax", models.DecimalField(decimal_places=2, default=0, max_digits=14)),
                ("amount_total", models.DecimalField(decimal_places=2, default=0, max_digits=14)),
                ("source", models.CharField(default="web", max_length=24)),
                ("created_at", models.DateTimeField(db_index=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={"ordering": ["-created_at"]},
        ),
        migrations.CreateModel(
            name="SyncRun",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("started_at", models.DateTimeField(auto_now_add=True)),
                ("finished_at", models.DateTimeField(blank=True, null=True)),
                ("synced_orders", models.IntegerField(default=0)),
                ("synced_lines", models.IntegerField(default=0)),
                ("status", models.CharField(default="ok", max_length=24)),
                ("error_message", models.TextField(blank=True, default="")),
            ],
        ),
        migrations.CreateModel(
            name="SyncedOrderLine",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("external_line_id", models.IntegerField(unique=True)),
                ("sku", models.CharField(db_index=True, max_length=40)),
                ("product_name", models.CharField(default="", max_length=160)),
                ("category_name", models.CharField(db_index=True, default="General", max_length=80)),
                ("quantity", models.PositiveIntegerField(default=0)),
                ("qty_delivered", models.PositiveIntegerField(default=0)),
                ("price_unit", models.DecimalField(decimal_places=2, default=0, max_digits=14)),
                ("old_price", models.DecimalField(decimal_places=2, default=0, max_digits=14)),
                ("discount", models.DecimalField(decimal_places=2, default=0, max_digits=6)),
                ("price_subtotal", models.DecimalField(decimal_places=2, default=0, max_digits=14)),
                ("price_total", models.DecimalField(decimal_places=2, default=0, max_digits=14)),
                ("created_at", models.DateTimeField(db_index=True)),
                (
                    "order",
                    models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="lines", to="reports.syncedorder"),
                ),
            ],
            options={"ordering": ["-created_at", "sku"]},
        ),
    ]
