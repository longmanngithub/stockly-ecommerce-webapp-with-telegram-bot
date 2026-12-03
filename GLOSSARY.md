# Stockly Domain Glossary (Odoo 20 Port)

- **SKU (`default_code`)**: Unique internal reference identifying a stockable product variant (`product.product`).
- **On-Hand Quantity (`qty_available`)**: Physical units currently stored in internal warehouse locations (`stock.quant.quantity`).
- **Reserved Quantity (`reserved_quantity`)**: Units locked by confirmed sales orders awaiting delivery (`stock.quant.reserved_quantity`).
- **Free / Available Quantity (`free_qty`)**: Unreserved units immediately available for new orders (`max(0, qty_available - reserved_quantity)`).
- **Forecasted Quantity (`virtual_available`)**: `qty_available + incoming_qty - outgoing_qty`.
- **Orderpoint (`stock.warehouse.orderpoint`)**: Reordering threshold (`product_min_qty`, `product_max_qty`). When `qty_forecast < product_min_qty`, the SKU triggers a low-stock alert.
- **Pricelist Rule (`product.pricelist.item`)**: Pricing rule evaluated in Odoo order (`applied_on ASC, min_quantity DESC, categ_id DESC, id DESC`) using `fixed`, `discount`, or `markup` with optional rounding, surcharge, and min/max margin clamps.
- **Quotation (`draft` / `sent`)**: Unconfirmed order with no stock reservation.
- **Sales Order (`sale`)**: Confirmed order that has reserved stock in `inventory-go` and generated an outbound picking.
- **Locked Order (`locked = true`)**: Confirmed sales order protected against cancellation (`action_lock`).
- **Delivery Status (`delivery_status`)**: `pending`, `started`, `partial`, or `full`, computed from outbound picking completion.
- **Synced Order (`reports.SyncedOrder`)**: Denormalized copy of order data in `reports-django`, keyed by unique `external_id`.
