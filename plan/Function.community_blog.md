# This file documents the function "community blog post" in the project:


### A community blog service. Details as follows:

#### General technical description:

1. All blog posts only accept text (markdown support). multimedia such as photos, audio, video are not supported (however links to external resources are allowed, such as links in markdown).
2. Every post have a tag and a category. The tags are generally used primarily for content searching and classification, users can create new tags and tag their own post, 15 tags are allowed maximum for each post. The category is primarily used internally to classify between different sectors of function across the blog service (to differentiate posts for the "floating bottle" and "tree hollow" sectors). The user cannot edit this field; it is automatically filled upon post creation. Owner: the user who created this post; this field is automatically filled and users cannot edit this field through regular use.
3. Tags are limited to 50 characters each.
4. Default posts have a body limit of 10-1000 characters; the limit may vary in different sectors of the service.
5. by default, users must login to post or comment on other's post. users without login can view posts.
6. Posts:
   1. Every post has: tags: user-defined, up to 15 tags per post, existing tags can be reused and new tags created; category: automatically filled, user cannot edit this field; title: user-defined, 1-250 characters; post body: user-defined, 10-1000 characters, supports Markdown and rich text; creation date: automatically filled, user cannot edit this field; type: private or public, user-defined;

#### There are 2 main sectors of the community blog:

1. "floating bottle": a place where people can posts anonymously, the posts will go into one category. users can randomly pick up a bottle (randomly recieve a post) and comment on it. every user can only comment once per bottle. users must login to comment on bottles or create new bottles, users without login can view bottles. when randomly receiving a new bottle, users can choose if they want to see bottles they already commented on, have not commented on, or no restrictions.
2. "tree hollow": a place where users can post regular post and reply to other's posts. these post will be in one category. every user can comment on other's posts. users must login to comment or create new posts, users not logged in can only view posts. users can search and filter for posts via keyword and tag.
