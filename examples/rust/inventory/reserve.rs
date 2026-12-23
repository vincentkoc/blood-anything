fn available(stock: i32) -> Option<i32> {
    if stock < 0 {
        return None;
    }
    Some(stock)
}

fn quota(priority: bool) -> Option<i32> {
    if priority {
        return None;
    }
    Some(10)
}

fn validate(stock: i32, units: i32, priority: bool) -> Result<i32, &'static str> {
    let count = available(stock).ok_or("missing stock")?;
    if units <= 0 {
        return Err("invalid quantity");
    }
    if units > count {
        return Err("out of stock");
    }
    if units > quota(priority).unwrap_or(count) {
        return Err("quota");
    }
    Ok(count)
}

pub fn reserve(stock: i32, units: i32, priority: bool) -> Result<i32, &'static str> {
    let count = validate(stock, units, priority)?;
    Ok(count - units)
}

pub fn can_reserve(stock: i32, units: i32, priority: bool) -> bool {
    reserve(stock, units, priority).is_ok()
}

pub fn reason(stock: i32, units: i32, priority: bool) -> &'static str {
    match reserve(stock, units, priority) {
        Ok(_) => "reserved",
        Err(message) => message,
    }
}
