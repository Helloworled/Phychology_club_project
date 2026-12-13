<script setup lang="ts">
import { Toaster } from 'vue-sonner'
</script>

<template>
  <Toaster
    :position="'top-right'"
    :rich-colors="true"
    :close-button="true"
    :theme="'system'"
    :duration="3200"
  />
</template>
