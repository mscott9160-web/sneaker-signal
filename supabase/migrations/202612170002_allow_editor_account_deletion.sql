-- Editor accounts could not be deleted while change history or articles referred to them. Deleting an
-- account now keeps that history and only removes the link to the person.
alter table public.editorial_changes
  drop constraint editorial_changes_editor_id_fkey,
  add constraint editorial_changes_editor_id_fkey
    foreign key (editor_id) references auth.users(id) on delete set null;

alter table public.articles
  drop constraint articles_author_id_fkey,
  add constraint articles_author_id_fkey
    foreign key (author_id) references auth.users(id) on delete set null;
