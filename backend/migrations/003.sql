create table duels(key uuid primary key,event uuid unique not null references events on delete cascade);
update modes set description='Ranked one on one duels in a VR headset. Both players report the match and the ranking updates when the reports agree.' where game='ricochet' and id='nexus';
update modes set description='Casual online matches against another player.' where game='ricochet' and id='quick'
