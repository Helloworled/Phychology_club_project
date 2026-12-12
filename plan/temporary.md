# *This file is temporary, it's content is subjected to constant change.*

Answers to questions regarding community post system:

1. the account ban and user block (user to user mutation) are different level systems running in parallel:
   1. users can set a block to block themselfs from seeing posts by their blocked account (this is a post filter layer thing). the block don't affect the blocked account, it's just a setting in the post filter.
   2. the account ban can only be operated by admin. account ban have an expires_at, if set to null then is permanent.
   3. the user set nickname is the account name (user can set it optionally when creating account, if not set then the server generates a random name). name review is not implemented for now.
2. title for a post can be nullable. if a post for tree hollow is nul then the title is not shown. floating bottles don't need titles.
3. the four reaction labels are only allowed on top level comments. one lable max per comment, optional. comment body is required. comment don't have a title.
4. users are allowed to reply to their own comments. there is no max depth restriction. when a parent comment is deleted, child comments exist and the parent comment will show "cmment deleted".
5. nested comments are only allowed in tree hollow. floating bottle comments cannot nest.
6. v1 should implement all floating-bottle mechanics scope.
7. the themes for floating bottles are the same (technical mechanic) with tags for posts.
8. private posts are: visible only to the author, excluded from search/random pickup, and not commentable by others. Can a floating bottle be private: no.
9. report and moderation queue are 2 seperate dynamics. the report are built, the moderation queue relys on ai features and are built seperately. content stays visible until an admin resolves it. Admin actions: dismiss, delete/hide content, block user. Can users report their own content: no. Does the bottle doc’s “no reporting bottles” rule still apply, or do reports cover all posts/comments: users can report a bottle.
10. report reason: an enum table. extra info is allowed to be entered as text.
11. users are allowed to edit a comment or post and there is no time limit. delete is soft delete.
12. notifications are currently not used. (it is just a system service of convenience for the future)
13. search: tree hollow post search uses user editable keyword for title and body and tag filters. plus an extra blocked user filter (configured by the user on a seperate page).

Considering the technical complexity of tree hollow and floating bottles, we now post the advise to seperate the 2 into 2 systems for decoupling. (the original coupled idea didn't take proper consideration of the technical complexity)
