-- The listing form and search filters need this catalog on every deployment.
insert into app_private.amenities(name) values
 ('Wi-Fi'),('Air conditioning'),('Private bathroom'),('Kitchen'),('Laundry'),('Parking'),
 ('Study area'),('Water included'),('Electricity included'),('CCTV') on conflict(name) do nothing;
