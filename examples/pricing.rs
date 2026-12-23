pub fn shipping(subtotal: i32, member: bool) -> i32 {
    if member || subtotal >= 5000 {
        0
    } else {
        795
    }
}
