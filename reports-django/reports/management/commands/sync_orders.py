from django.core.management.base import BaseCommand

from reports.services import sync_orders_from_laravel


class Command(BaseCommand):
    help = "Pull orders from the Laravel API and upsert into the reports database"

    def handle(self, *args, **options):
        run = sync_orders_from_laravel()
        self.stdout.write(f"Synced {run.synced_orders} orders ({run.synced_lines} lines)")
