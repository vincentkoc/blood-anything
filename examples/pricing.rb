def shipping(subtotal, member)
  member || subtotal >= 5000 ? 0 : 795
end
