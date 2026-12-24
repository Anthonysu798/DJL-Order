-- 0056 · The restaurant of a cart, checkout or order the reader already holds, whatever the store's state is now (EC-243).
-- A stopped or retired store leaves the public site, so row-level security hides it; the person who was paying there must
-- still read "nothing was charged", and an order must keep its restaurant's name, clock and address. Display fields only:
-- nothing here says whether the store sells, so paying stays impossible. Same holder rule as checkout_seller (0054).
-- `legal_name` is for the seller line of a payment from a chat, where no checkout exists yet (06 §5.9b). Forward-only.
CREATE FUNCTION cart_store(p_cart uuid)
  RETURNS TABLE (name text, slug text, timezone text, pickup_instructions text, address_line1 text, city text, province text, postal_code text, legal_name text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT s.name, s.slug, s.timezone, s.pickup_instructions, s.address_line1, s.city, s.province, s.postal_code, m.legal_name
      FROM carts k JOIN stores s ON s.id = k.store_id JOIN merchants m ON m.id = s.merchant_id
     WHERE k.id = p_cart AND (k.user_id = app_user_id() OR k.id = ANY (app_guest_cart_ids()))
  $$;
REVOKE ALL ON FUNCTION cart_store(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cart_store(uuid) TO app_rw, app_system;
