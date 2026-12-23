pub fn postage(grams: i32, local: bool) -> Result<i32, &'static str> {
    if grams <= 0 {
        return Err("nonpositive");
    }
    if grams > 30_000 {
        return Err("too heavy");
    }
    let base = if local { 300 } else { 800 };
    Ok(base + (grams - 1) / 500 * 50)
}
