-- Expose product_source_links (no raw_payload) on get_product_detail for attribution UI.
-- e.g. open_food_facts → ODbL badge on mobile product card.

create or replace function public.get_product_detail(p_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  perform public.assert_rpc_rate_limit('get_product_detail', 120);
  select jsonb_build_object(
    'product', jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'brand_name', p.brand_name,
      'manufacturer_name', p.manufacturer_name,
      'barcode', p.barcode,
      'report_no', p.report_no,
      'daily_dose_text', p.daily_dose_text,
      'how_to_take_text', p.how_to_take_text,
      'timing_text', p.timing_text,
      'min_interval_hours', p.min_interval_hours,
      'form', p.form,
      'image_url', p.image_url,
      'data_completeness', p.data_completeness
    ),
    'claims', coalesce((
      select jsonb_agg(jsonb_build_object(
        'claim_text', c.claim_text,
        'claim_code', c.claim_code,
        'source_system', c.source_system
      ) order by c.created_at)
      from public.product_claims c where c.product_id = p.id
    ), '[]'::jsonb),
    'ingredients', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', i.name,
        'amount_text', pi.amount_text,
        'amount_value', pi.amount_value,
        'amount_unit', pi.amount_unit,
        'is_primary', pi.is_primary
      ) order by pi.is_primary desc, i.name)
      from public.product_ingredients pi
      join public.ingredients i on i.id = pi.ingredient_id
      where pi.product_id = p.id
    ), '[]'::jsonb),
    'data_sources', coalesce((
      select jsonb_agg(jsonb_build_object(
        'source_system', psl.source_system,
        'external_key', psl.external_key
      ) order by psl.last_seen_at desc nulls last)
      from public.product_source_links psl
      where psl.product_id = p.id
    ), '[]'::jsonb),
    'active_issues_confirmed', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', iss.id,
        'issue_type', iss.issue_type,
        'title', iss.title,
        'summary', iss.summary,
        'source_url', iss.source_url,
        'published_at', iss.published_at,
        'link_method', pil.link_method,
        'confidence', pil.confidence,
        'trust_tier', 'confirmed'
      ) order by iss.published_at desc nulls last)
      from public.product_issue_links pil
      join public.issues iss on iss.id = pil.issue_id
      where pil.product_id = p.id
        and iss.status = 'active'
        and (
          (pil.link_method = 'exact_report_no' and pil.confidence >= 0.95)
          or (pil.link_method = 'exact_barcode' and pil.confidence >= 0.99)
          or (pil.link_method = 'manual')
        )
    ), '[]'::jsonb),
    'active_issues_possible', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', iss.id,
        'issue_type', iss.issue_type,
        'title', iss.title,
        'summary', iss.summary,
        'source_url', iss.source_url,
        'published_at', iss.published_at,
        'link_method', pil.link_method,
        'confidence', pil.confidence,
        'manufacturer_matched', pil.manufacturer_matched,
        'trust_tier', 'possible'
      ) order by iss.published_at desc nulls last)
      from public.product_issue_links pil
      join public.issues iss on iss.id = pil.issue_id
      where pil.product_id = p.id
        and iss.status = 'active'
        and pil.link_method = 'name_brand'
        and pil.confidence >= 0.80
        and pil.manufacturer_matched = true
    ), '[]'::jsonb)
  )
  into result
  from public.products p
  where p.id = p_id and p.is_active = true;
  return result;
end;
$$;

grant execute on function public.get_product_detail(uuid) to anon, authenticated;
