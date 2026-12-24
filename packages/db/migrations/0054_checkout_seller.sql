-- 0054 · Who sells, shown before Pay (S6, 07 §4, 10 LEGAL). The checkout page runs as a guest and can't read merchants;
-- this answers for one checkout, to the holder of its cart only (same rule as order_seller in 0033). Forward-only.
CREATE FUNCTION checkout_seller(p_checkout uuid)
  RETURNS TABLE (legal_name text, address text, city text, province text, postal_code text, phone text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT m.legal_name, s.address_line1, s.city, s.province, s.postal_code, s.phone_e164
      FROM checkouts c JOIN carts k ON k.id = c.cart_id JOIN stores s ON s.id = k.store_id JOIN merchants m ON m.id = s.merchant_id
     WHERE c.id = p_checkout AND (k.user_id = app_user_id() OR k.id = ANY (app_guest_cart_ids()))
  $$;
REVOKE ALL ON FUNCTION checkout_seller(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION checkout_seller(uuid) TO app_rw, app_system;
