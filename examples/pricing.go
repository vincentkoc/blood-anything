package pricing

func Shipping(subtotal int, member bool) int {
	if member || subtotal >= 5000 {
		return 0
	}
	return 795
}
