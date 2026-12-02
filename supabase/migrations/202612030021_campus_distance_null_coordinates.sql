-- PostgreSQL ignores nulls in least/greatest, so a missing coordinate otherwise looks like 0 km.
alter function app_private.distance_km(numeric, numeric, numeric, numeric) strict;
