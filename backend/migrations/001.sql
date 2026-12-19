create table users(id uuid primary key default gen_random_uuid(),username text unique not null,email text unique not null,password_hash text not null,verified boolean default false,admin boolean default false,banned boolean default false,public boolean default false,avatar text default '⚡',created_at timestamptz default now());
create unique index uname on users(lower(username));
create table tokens(hash text primary key,uid uuid references users on delete cascade,kind text,expires timestamptz);
create index user_tokens on tokens(uid);
create table external_accounts(uid uuid references users on delete cascade,provider text,org_id text,app_id text,external_id text,linked_at timestamptz default now(),primary key(uid,provider),unique(provider,org_id),unique(provider,app_id,external_id));
create table games(id text primary key,name text not null,description text,status text,metadata jsonb);
create table modes(game text references games,id text,name text,description text,kind text check(kind in ('run','ranked','friendly','story')),primary key(game,id));
create table rules(game text,mode text,version text not null,k int default 32,initial int default 1000,minimum int default 5,placements int default 5,primary key(game,mode),foreign key(game,mode) references modes);
create table news(id uuid primary key default gen_random_uuid(),game text references games,title text,body text,category text,published boolean default false,created_at timestamptz default now());
create table profiles(uid uuid references users on delete cascade,game text references games,progression jsonb default '{}',primary key(uid,game));
create table seasons(id uuid primary key default gen_random_uuid(),game text,mode text,name text,starts timestamptz,ends timestamptz,check(ends>starts),foreign key(game,mode) references modes);
create table events(id uuid primary key default gen_random_uuid(),game text,mode text,kind text,version text,request_id uuid,owner_id uuid references users on delete set null,opponent uuid references users on delete set null,started timestamptz default now(),finished timestamptz,status text default 'open' check(status in ('open','pending','disputed','valid','rejected')),flag text,unique(owner_id,request_id),foreign key(game,mode) references modes);
create index event_board on events(game,mode,status,finished);
create table submissions(event uuid references events,uid uuid references users on delete cascade,body jsonb,primary key(event,uid));
create table results(event uuid references events,uid uuid references users on delete cascade,score int,level int,won boolean,before_rating int,after_rating int,primary key(event,uid));
create index personal on results(uid);
create table ratings(game text,mode text,uid uuid references users on delete cascade,rating int,played int,wins int,primary key(game,mode,uid),foreign key(game,mode) references modes);
create table reports(id uuid primary key default gen_random_uuid(),game text references games,email text,category text,body text,status text default 'open',created_at timestamptz default now());
create table achievements(uid uuid references users on delete cascade,game text references games,name text,primary key(uid,game,name));
create table audit(id uuid primary key default gen_random_uuid(),actor uuid references users on delete set null,action text,target text,created_at timestamptz default now());
insert into games values('ricochet','RICOCHET: OVERLOAD','Strike energy balls, bend shots off the walls and defend your goal in a futuristic VR racket sport.','In development','{"cover":"/assets/04.jpg","gallery":["/assets/03.jpg","/assets/04.jpg","/assets/board.jpg"],"platforms":"Meta Quest 3 / 3S","features":["Racket spin and bank shots","Energy pistol and power upgrades","Training with R.I.C.O."],"support":"Standalone VR for Quest 3 and Quest 3S. Release date to be announced."}');
insert into modes values
('ricochet','story','Story Mode','Train with R.I.C.O. and face seven champions, from Nova to Axiom.','story'),
('ricochet','pit','The Pit','Survive 50 levels across five sectors, defeat five bosses and push into endless play.','run'),
('ricochet','arena','Arena','Send energy balls and drones through the opposing goal. First to five wins.','friendly'),
('ricochet','quick','Quick Match','Casual matches with friends are planned.','friendly'),
('ricochet','nexus','The Nexus','Ranked duels are planned after story completion.','ranked');
insert into rules(game,mode,version) select game,id,'1.0.0' from modes;
insert into news(game,title,body,category,published) values('ricochet','Inside The Pit','Five sectors. Fifty levels. Each tenth level ends with a boss. We are building a training ground where every lost ball costs a life.','Development',true);
