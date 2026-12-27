create table device_links(code text primary key,device text unique not null,uid uuid references users on delete cascade,expires timestamptz not null);
create index device_link_expiry on device_links(expires);
