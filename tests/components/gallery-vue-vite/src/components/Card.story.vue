<script setup lang="ts">
import { ref } from 'vue';

const clicks = ref(0);
</script>

<template>
  <button @click="clicks++">SFC Button</button>
  <output data-testid="sfc-clicks">{{ clicks }}</output>
</template>
