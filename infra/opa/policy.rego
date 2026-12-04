package stockly.authz

import rego.v1

# Explicit grants added after unioning all assigned role permissions; explicit revokes always win.
effective_permissions contains perm if {
	"super_admin" in input.user.roles
	some perm in input.all_permissions
}

effective_permissions contains perm if {
	not "super_admin" in input.user.roles
	some perm in input.user.roles_permissions
	not perm in input.user.revokes
}

effective_permissions contains perm if {
	some perm in input.user.grants
	not perm in input.user.revokes
}

# Coarse + fine-grained permission decision
default allow := false

allow if {
	input.user.is_active == true
	input.action in effective_permissions
}

# Customer ABAC ownership check (own orders / invoices only)
allow if {
	input.user.is_active == true
	"customer" in input.user.roles
	input.action in {"orders.read_own", "orders.cancel_own", "invoices.read_own"}
	input.resource.owner_id != null
	input.resource.owner_id == input.user.partner_id
}
