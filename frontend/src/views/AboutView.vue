<script setup lang="ts">
import { RouterLink } from 'vue-router'
</script>

<template>
  <div class="page-narrow">
    <h1 class="text-2xl font-semibold tracking-tight">About Psychology Club</h1>
    <div class="prose-body mt-4">
      <p>
        Psychology Club is a small, content-first community for reflection and mutual support. It is
        built around two independent spaces:
      </p>
      <ul>
        <li>
          <strong>Tree Hollow</strong> — longer posts with nested discussion, public or private, so
          you can choose how visible your thoughts are.
        </li>
        <li>
          <strong>Floating Bottles</strong> — short-lived anonymous notes. Every writer and
          commenter stays unidentified, and each bottle accepts a single comment from each reader.
        </li>
      </ul>
      <p>
        Posts, bottles, and comments are written in Markdown. Images and embedded media are not
        supported; the focus stays on words.
      </p>
      <p>
        Your session is protected with HttpOnly cookies. Content can be reported, and moderators can
        dismiss reports, remove content, or apply account bans. Blocks are private filters that keep
        specific authors out of your personalized feed.
      </p>
    </div>
    <div class="mt-6 flex gap-2">
      <RouterLink :to="{ name: 'tree-hollow' }" class="btn-primary">Visit Tree Hollow</RouterLink>
      <RouterLink :to="{ name: 'home' }" class="btn-secondary">Back home</RouterLink>
    </div>
  </div>
</template>
