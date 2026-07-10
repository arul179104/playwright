<script setup lang="ts">
import { onMounted, ref } from 'vue';

const props = defineProps<{ userId: number }>();
const name = ref('');

onMounted(async () => {
  const response = await fetch(`/api/user/${props.userId}`);
  name.value = (await response.json()).name;
});
</script>

<template>
  <div class="user-card">{{ name ? `Name: ${name}` : 'Loading...' }}</div>
</template>
