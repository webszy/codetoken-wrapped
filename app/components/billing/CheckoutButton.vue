<script setup lang="ts">
defineProps<{ priceCode: string }>()
const configured = !import.meta.dev && useRuntimeConfig().public.clerkConfigured
</script>
<template><ClientOnly v-if="configured"><LazyBillingClerkCheckoutButton :price-code="priceCode" /><template #fallback><UButton disabled>Loading…</UButton></template></ClientOnly><UButton v-else disabled>Purchases unavailable</UButton></template>
