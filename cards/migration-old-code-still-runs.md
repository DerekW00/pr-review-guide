---
id: "migration-old-code-still-runs"
title: "Can the previous release run on this schema?"
glance: "During a deploy and after a rollback, old code uses the new schema. A one-step rename or drop breaks it."
version: 1
status: "draft"
wave: 1
license: "CC-BY-4.0"
apply: "The migration has run and the new code is rolled back. Which query fails?"
points:
  - id: "a"
    text: "You name the reads and writes that old code does on the changed object."
  - id: "b"
    text: "You give the deploy order: what runs first, the migration or the new code."
  - id: "c"
    text: "You say how to add the new shape first and remove the old shape in a later release."
sources:
  - title: "Kubernetes documentation: Deployments"
    url: "https://kubernetes.io/docs/concepts/workloads/controllers/deployment/"
  - title: "GitLab documentation: Avoiding downtime in migrations"
    url: "https://docs.gitlab.com/development/database/avoiding_downtime_in_migrations/"
  - title: "Danilo Sato on martinfowler.com: Parallel Change"
    url: "https://martinfowler.com/bliki/ParallelChange.html"
---

## Problem and solution

A team renames a column. One change holds the migration and the code that uses the new name. The tests pass, because they run only the new code on the new schema.

The deploy starts. The migration runs first. Some servers still run the old release, and they ask for the old name. Those requests fail. Then the team sees a different bug and rolls back the code. The rollback does not rename the column back. Now every server asks for a column that is not there.

The decision is to change the schema in steps, so that two releases can use it at the same time. This is often called "expand and contract". First add the new shape. Then move the code and the data to it. Remove the old shape in a later release, when no running code and no likely rollback needs it.

```sql
-- Release 1: add. Old code does not use it.
ALTER TABLE users ADD COLUMN display_name text;
-- Release 1 code: writes both columns, reads the old one.
-- When all servers run release 1: copy name into display_name.
-- Release 2 code: reads display_name, still writes both.
-- If name is NOT NULL, remove that rule before release 3.
-- Release 3 code: no use of name, also not in ORM column lists.
-- When no rollback to release 2 is likely: remove the old column.
ALTER TABLE users DROP COLUMN name;
```

The cost is more releases, temporary code, and a cleanup task that someone must own.

## Does not apply when

- This same unit creates the table, so no released code uses it.
- The line is in a down migration.

## Check in this diff

- Which deployed code reads or writes the changed table or column? Include jobs and other services.
- Which runs first in your deploy, the migration or the new code?
- After a code rollback, can the old release still read and write?
