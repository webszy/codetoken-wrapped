<script setup lang="ts">
import { privacyPolicy } from '~/content/legal/privacy'

definePageMeta({ layout: false })
</script>

<template>
  <MarketingLegalDocument :document="privacyPolicy" />
</template>
