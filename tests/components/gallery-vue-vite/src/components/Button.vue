<script setup lang="ts">
defineProps<{ title: string, disabled?: boolean }>();
const emit = defineEmits<{ (e: 'click'): void }>();
</script>

<template>
  <button :disabled="disabled" @click="emit('click')">{{ title }}</button>
</template>
