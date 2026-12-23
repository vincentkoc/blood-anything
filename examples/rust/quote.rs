fn zone(region: &str) -> i32 {
    match region {
        "US" | "CA" => 300,
        "日本" => 500,
        _ => 800,
    }
}

pub fn quote(region: &str, grams: i32, member: bool) -> i32 {
    if grams <= 0 {
        return 0;
    }
    let tier = match grams {
        1..=500 => 50,
        501..=1_000 => 100,
        _ => 350,
    };
    let discount = if member { 50 } else { 0 };
    zone(region) + tier - discount
}
