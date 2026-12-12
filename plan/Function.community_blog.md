# This file documents the function "community blog post" in the project:

> Status: the community-blog API is implemented in the backend. This document describes the implemented functionality.


### Overview:

1. The community blog consists of two independent subsystems:
   1. **Tree hollow** (`tree_hollow`): public, pseudonymous, long-form discussion with nested replies and search.
   2. **Floating bottle** (`floating_bottle`): anonymous, random-pickup messages with one reply per picker and strict lifecycle limits.
2. The two subsystems are separated at the table and API level. Each has its own posts, comments, and routes. There is no shared `posts` table and no `category` enum.
3. Cross-cutting services are shared: authentication, tags, reports, user blocks, account bans, and future moderation/notifications. Sharing these services does not couple the two content models.
4. Both subsystems are text-only:
   1. Content is stored as Markdown source text.
   2. Binary uploads are not supported. Images, audio, video, and embedded media are not supported in either subsystem.
   3. Raw HTML is not accepted. Markdown links are stored as text; the application does not fetch or embed external resources.
5. v1 has no AI moderation queue. Reports are handled manually by admins. AI-assisted moderation is a future feature and does not replace the report system.
6. Neither subsystem has likes, favorites, view counts, visitor logs, heat ranking, comment ranking, or private messaging. Content is not promoted algorithmically.

### Common rules:

1. Access:
   1. Tree hollow posts and comments are readable without login. Login is required to create or modify content, report content, or manage blocks.
   2. Every floating-bottle endpoint requires login, including viewing, picking, commenting, and reporting.
   3. A pending-deletion account is rejected by every authenticated blog endpoint with `ACCOUNT_PENDING_DELETION`, except where `Function.authentication.md` defines a more specific response.
   4. The dev account has no `users` row and must not create or own blog content, comments, reports, blocks, or bans. It may use admin maintenance endpoints but must not use persisted user-owned resources.
   5. An account ban restricts writes as defined in section "Account bans"; a user block is only a viewer-side filter and never affects the blocked account.

2. Content format:
   1. Post and comment bodies are plain text with Markdown formatting. Whitespace-only content is rejected.
   2. Character limits are enforced by the application layer, even when a database column allows more characters.
   3. Content is not edited or reformatted server-side. Markdown rendering is performed safely on output.
   4. A post or comment may be edited only while it is not soft-deleted.

3. Tags:
   1. Tree hollow tags and floating-bottle themes use one shared tag namespace and the same table.
   2. Tag names are trimmed, case-insensitive unique, and limited to 50 characters.
   3. Users may reuse an existing tag or create a new one while creating or editing their own post or bottle.
   4. A post or bottle may have 0 to 15 tags. Duplicate tags are rejected.
   5. Tags are displayed on both subsystems. Global tags cannot be renamed or deleted by regular users. Tag moderation is deferred.

4. Editing and deletion:
   1. Authors may edit their own posts, bottles, and comments with no time limit, except for the floating-bottle per-bottle edit cap.
   2. Every successful edit updates the record's modification timestamp.
   3. Deletion is soft deletion. A user cannot restore a deleted record.
   4. Soft-deleted content is hidden from normal user-facing endpoints and is retained internally for report handling and account-deletion processing.
   5. A soft-deleted tree-hollow comment that still has non-deleted descendants is returned as a "comment deleted" placeholder so the reply tree remains readable.
   6. A soft-deleted leaf comment is omitted.
   7. Deleting a post or bottle hides all of its comments from normal endpoints.

5. Reports:
   1. Users can report tree-hollow posts, tree-hollow comments, bottles, and bottle comments.
   2. A user cannot report their own content.
   3. A report records the reporter, target type, target ID, a reason from the shared `report_reasons` lookup table, and optional free-text details.
   4. Only one report per reporter per target is allowed.
   5. Reported content stays visible until an admin resolves the report.
   6. Admin actions are: dismiss the report, soft-delete the reported content, or ban the author. The report stores who handled it, when, and the resolution.
   7. The floating-bottle rule that bottles cannot be reported is superseded: bottles and bottle comments are reportable.

6. User blocks:
   1. A user block is a user-to-user filter and is separate from an account ban.
   2. A blocked user is not notified and is not restricted. The blocker simply stops seeing the blocked user's posts and bottles in filterable lists.
   3. Tree-hollow lists and search exclude posts authored by blocked users.
   4. Floating-bottle random pickup excludes bottles authored by blocked users.
   5. A user cannot block themselves.
   6. Blocks do not hide comments in v1 and do not block direct access by ID or URL. A block is a feed filter, not an authorization rule.
   7. Blocks are managed on a separate user settings page.

7. Account bans:
   1. Only an admin can ban or unban an account.
   2. A ban has an `expires_at`. A null expiry means the ban is permanent. Expired bans stop applying automatically.
   3. A banned user may still log in and read content.
   4. A ban prevents creating or editing tree-hollow posts, bottles, and comments, and prevents requesting account deletion.
   5. A ban does not prevent deleting one's own content or submitting reports.
   6. A ban does not automatically hide or delete the banned user's existing content.

8. Interaction with account deletion:
   1. When a regular account is deleted with `keepPosts = true`, its tree-hollow posts and bottles are retained with `user_id = NULL` (orphaned). Orphaned tree-hollow posts display a neutral deleted-author label; orphaned bottles remain anonymous.
   2. When a regular account is deleted with `keepPosts = false`, its tree-hollow posts and bottles are deleted together with all comments under them.
   3. Regardless of `keepPosts`, all comments authored by the deleted account are deleted in both subsystems, including comments on other users' posts and bottles.
   4. Private orphaned tree-hollow posts remain stored but are never exposed through a user-facing endpoint.
   5. An account that is pending deletion cannot create, edit, report, or otherwise use blog endpoints.

9. Notifications:
   1. Internal notifications are not emitted by the community blog in v1. The notification service remains available for future use.

10. Rate limiting and pagination:
    1. Per-endpoint rate limits apply to content creation, editing, reporting, blocking, pickup, and admin actions.
    2. List endpoints use cursor pagination and return a maximum page size of 100.
    3. List endpoints never expose soft-deleted content, except the comment-placeholder rule above.

### Tree hollow:

1. Purpose and access:
   1. Tree hollow is a pseudonymous community space for public posts and discussion.
   2. Public posts and their comments are readable without login. Login is required to create a post, comment, reply, report, or block a user.
   3. Tree hollow is permanently separated from the floating-bottle subsystem.

2. Posts:
   1. A tree-hollow post has:
      1. `title`: nullable. When present, 1-250 characters. A null title is not displayed.
      2. `body`: required, 10-1000 characters, Markdown text.
      3. `visibility`: `public` or `private`.
      4. `tags`: 0-15 shared tags.
      5. Creation and modification timestamps.
      6. Author reference. `user_id` is nullable only for orphaned posts created by account deletion.
   2. The subsystem identifier is implicit in the tree-hollow tables. There is no category field in the request.
   3. Public posts are visible to everyone. Private posts are visible only to their author and are excluded from lists, search, and tag filters.
   4. Other users cannot comment on a private post. The author may add comments to their own private post; those comments are visible only to the author.
   5. The post author may edit and soft-delete their own post.
   6. The API exposes the author's account nickname as the public pseudonym. It never exposes the author's email, account ID, account type, or real identity.
   7. The account nickname is the account's `username`, chosen at registration or generated by the server. A separate tree-hollow nickname and nickname-review flow do not exist in v1.

3. Comments:
   1. Comments are attached to one tree-hollow post.
   2. A comment has a required body of 1-1000 characters, an optional reaction label on top-level comments only, an author reference, and creation and modification timestamps.
   3. Comments support nested replies with no maximum depth. Each reply references its parent comment and must belong to the same post.
   4. Users may reply to their own comments.
   5. Reaction labels are allowed only on top-level comments. A reply cannot carry a reaction label.
   6. Top-level comments may use a reaction label alone, or a reaction label together with body text. The body is always required.
   7. The API must reject cycles and parent comments from a different post.
   8. When a parent comment is soft-deleted and has non-deleted descendants, the parent is returned as a "comment deleted" placeholder with its body and author hidden, and its children remain readable. When it has no non-deleted descendants, it is omitted.
   9. Comments are returned in chronological order. There is no ranking, score, or popularity ordering.

4. Reaction labels:
   1. The fixed labels are:
      1. `shared_experience` — "我也经历过" / "I have been through this too".
      2. `understand_you` — "我理解你" / "I understand you".
      3. `different_perspective` — "一个不同的角度" / "A different perspective".
      4. `have_a_question` — "我想问你一个问题" / "I want to ask you a question".
   2. At most one label may be attached to a top-level comment.
   3. Labels are optional. The comment body is mandatory regardless of whether a label is present.
   4. Labels are public reactions only. They do not create likes, favorites, counts, rankings, or notifications in v1.

5. Feed and search:
   1. The public tree-hollow feed lists public, non-deleted posts newest first.
   2. A keyword query performs case-insensitive substring search over the title and body. A null title contributes nothing to the search.
   3. Tag filters match posts that carry the selected tags. Multiple selected tags use AND semantics.
   4. The feed excludes private posts, soft-deleted posts, and posts authored by users the viewer has blocked.
   5. No view count, visitor count, like count, favorite count, or hot ranking is stored or exposed.
   6. A direct request for a public post returns it if it is active. A private post is returned only to its author.
   7. Direct access is not affected by user blocks; blocks filter lists only.

6. Reporting:
   1. Tree-hollow posts and comments can be reported by any authenticated user other than their author.
   2. Reports follow the shared report rules. Content remains visible until an admin acts.

### Floating bottle:

1. Purpose and access:
   1. Floating bottle is an anonymous random-pickup space. Every endpoint requires login.
   2. There is no public chronological feed. A user may access:
      1. A randomly picked bottle.
      2. Their own created bottles.
      3. Bottles they have commented on.
   3. The author of a bottle or bottle comment is never exposed to other users. The author may see their own records and an ownership marker.

2. Creation:
   1. A bottle has:
      1. No title.
      2. A required body of 10-1000 characters, Markdown text.
      3. 0-15 shared tags, used as the bottle's themes.
      4. `open_until`: the creator-selected time until which the bottle accepts pickup and new comments.
      5. A per-bottle edit counter.
      6. Creation and modification timestamps.
      7. An author reference that is nullable only for orphaned bottles created by account deletion.
   2. A bottle cannot be private.
   3. The creator chooses an open duration from 1 day, 1 week, 1 month, or 3 months. The default is 1 week.
   4. A user may create at most 3 bottles per day. The daily quota resets at 00:00 in the configured daily-quota timezone (default `Asia/Shanghai`).
   5. Bottles are text-only. Images and other multimedia are not supported.

3. Themes:
   1. Bottle themes are ordinary shared tags.
   2. Themes are stored and displayed with the bottle.
   3. v1 random pickup is not filtered by theme.
   4. AI-generated themes are a future feature and are not part of v1.

4. Random pickup:
   1. A logged-in user can request a random bottle.
   2. The pickup filter has three modes:
      1. `all`: no restriction.
      2. `not_commented`: bottles the user has not commented on.
      3. `commented`: bottles the user has already commented on.
   3. Pickup candidates exclude:
      1. The user's own bottles.
      2. Soft-deleted bottles.
      3. Closed bottles whose `open_until` has passed.
      4. Bottles authored by users the viewer has blocked.
   4. Each successful pickup consumes one daily pickup. A user may pick at most 20 bottles per day. The daily quota resets at 00:00 in the configured daily-quota timezone.
   5. A bottle with 150 or more active comments is "full". Full bottles have a lower pickup weight but can still be returned. If a full bottle is returned, it does not consume the daily pickup quota.
   6. A pickup returns the bottle content and the current comment state needed by the client. It does not reveal the author's identity.

5. Comments:
   1. Each user may post at most one top-level comment on a given bottle, ever. The restriction continues to apply after the user soft-deletes their comment.
   2. Bottle comments cannot be nested. There are no replies to comments in the floating-bottle subsystem.
   3. A bottle comment has a required body of 1-1000 characters and no title and no reaction label.
   4. The comment author may edit and soft-delete their own comment with no time limit. Editing does not reset the one-comment-per-user rule.
   5. A bottle accepts new comments only while it is open and has fewer than 150 active comments.
   6. When the active comment count reaches 150, the bottle is full and no new comments are accepted. Soft-deleting a comment reduces the active count and may allow a new comment if the bottle is still open.
   7. Comments are returned in chronological order.
   8. The comment author's identity is never exposed to other users. The author sees an ownership marker on their own comment.

6. Bottle lifetime:
   1. A bottle is open until `open_until`.
   2. After `open_until`, the bottle is closed:
      1. It is excluded from random pickup.
      2. It rejects new comments.
      3. Its author and users who have already commented on it may still view it.
      4. Other users receive a not-found response.
   3. The author may change `open_until` while editing, subject to the per-bottle edit cap. Changing it counts as an edit.

7. Editing and deletion:
   1. The bottle author may edit the body, tags, and open time at most 3 times per bottle.
   2. Each successful edit increments the edit counter. After the third edit, further edits are rejected. The author may still delete the bottle.
   3. The author may soft-delete their own bottle at any time.
   4. Soft-deleting a bottle hides it and its comments from normal endpoints and excludes it from pickup.
   5. Bottle comment editing and deletion follow the common soft-deletion rules and do not count toward the bottle edit cap.

8. Reporting:
   1. Bottles and bottle comments can be reported by any authenticated user other than their author.
   2. Reports follow the shared report rules. Content remains visible until an admin acts.
   3. Reporting never reveals the reporter's identity to the reported user.

### Field limits:

| Field | Limit |
| --- | --- |
| Tree-hollow title | Nullable; when present, 1-250 characters |
| Tree-hollow post body | 10-1000 characters |
| Bottle body | 10-1000 characters |
| Tree-hollow comment body | 1-1000 characters |
| Bottle comment body | 1-1000 characters |
| Tag / theme name | 1-50 characters |
| Tags per tree-hollow post | 0-15 |
| Tags per bottle | 0-15 |
| Report details | 0-2000 characters |
| Tree-hollow reply depth | No maximum; cycles and cross-post parents rejected |
| Bottle reply depth | No replies |
| Active comments per bottle | 150 maximum |
| Bottle pickups per user per day | 20 successful pickups |
| Bottle creations per user per day | 3 |
| Bottle edits per bottle | 3 |

### Out of scope in v1:

1. AI moderation queue and automated content interception.
2. AI-generated bottle themes.
3. Draft autosave.
4. Nickname review.
5. Blog notifications.
6. Tag moderation.
7. View counts, visitor logs, likes, favorites, heat rankings, and private messaging.
