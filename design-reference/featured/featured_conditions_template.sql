-- Adds answers the shared guess list lacks. Inserts only: a name already in the list (ignoring
-- capitals and outer spaces) is skipped, and no existing row changes.
-- The live table has only id, name and created_at. There is no category column, although CLAUDE.md
-- and the Condition type mention one, so insert the name alone.
-- The upload command runs the same statement for each case; this file is the template.
insert into conditions (name)
select v.name
from (values ('Example new diagnosis')) as v(name)   -- one line per answer
where not exists (select 1 from conditions c where lower(trim(c.name)) = lower(trim(v.name)));
