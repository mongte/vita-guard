# API cheatsheet (quick patterns)

Source: https://openfoodfacts.github.io/openfoodfacts-server/api/ref-cheatsheet/

## Product GET

```text
/api/v2/product/{code}.json
/api/v2/product/{code}.json?fields=product_name,brands,nutriments
/api/v2/product/{code}.json?blame=1
```

## Multi-code search

```text
/api/v2/search?code=3263859883713,8437011606013&fields=code,product_name
```

## Nutrition write helpers (POST product_jqm2.pl)

```text
no_nutrition_data=on
nutrition_data_per=100g
nutrition_data_per=serving
serving_size=38g
nutriment_energy=450
nutriment_energy_unit=kJ
nutriment_energy-kj_prepared=...
add_categories=...
add_labels=...
add_brands=...
```

## Suggest

```text
/cgi/suggest.pl?tagtype=brands&term=f
/cgi/suggest.pl?tagtype=categories&term=f
```

## v3 taxonomy suggestions

```text
/api/v3/taxonomy_suggestions?tagtype=categories&string=organic
```

## User-Agent

```http
User-Agent: VitaGuard/0.1 (dev@example.com)
```

## Staging

```text
https://world.openfoodfacts.net/...
Authorization: Basic off:off
```
