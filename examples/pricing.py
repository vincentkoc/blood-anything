def shipping(subtotal: int, member: bool) -> int:
    """Shipping in cents. Members and orders of $50 or more ship free."""
    return 0 if member or subtotal >= 5000 else 795
